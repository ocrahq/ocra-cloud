import { beforeEach, expect, it } from "vitest";
import { stopText } from "../src/auto-review/failure-note.js";
import { settle } from "../src/auto-review/work.js";
import { JOB_ATTEMPTS } from "../src/db/job-recovery.js";
import { scoped } from "../src/db/scoped.js";
import type { BotTokens } from "../src/platforms/bot.js";
import type { CodePlatform } from "../src/platforms/platform.js";
import { db, resetDb, signIn } from "./helpers.js";

// A hosted review that gives up says so on its pull request, as the bot,
// with what to do next; one that will run again says nothing yet.

beforeEach(resetDb);

const HEAD = "a".repeat(40);

async function setUp(keys: { provider: string; checkStatus: "ok" | "invalid" }[] = []) {
  const me = await signIn(42, "mona");
  const data = scoped(db, me.account.id);
  const repoId = await data.insert("reviewRepos", {
    platform: "github",
    host: "github.com",
    platformRepoId: "11",
    fullName: "octo/api",
  });
  for (const k of keys)
    await data.insert("providerKeys", { ...k, wrappedKey: "w", ciphertext: "c", last4: "abcd" });
  const jobId = await data.insert("reviewJobs", {
    reviewRepoId: repoId,
    number: 9,
    head: HEAD,
    state: "running",
    attempts: JOB_ATTEMPTS,
  });
  const comments: { fullName: string; number: number; body: string }[] = [];
  const platform = {
    kind: "github",
    host: "github.com",
    actions: {
      comment: async (_token: string, fullName: string, number: number, body: string) => {
        comments.push({ fullName, number, body });
        return "done";
      },
    },
  } as unknown as CodePlatform;
  const bots: BotTokens = { forRepo: async () => ({ token: "bot" }) };
  const source = {
    db,
    dailyCalls: 100,
    platforms: [platform],
    bots,
    publicUrl: "https://console.test",
  };
  const ref = {
    kind: "review" as const,
    id: jobId,
    accountId: me.account.id,
    attempts: JOB_ATTEMPTS,
  };
  return { source, ref, comments };
}

it("says on the pull request that the review stopped, and how to run it again", async () => {
  const { source, ref, comments } = await setUp([{ provider: "anthropic", checkStatus: "ok" }]);
  await settle(source, ref, "review_failed", new Date());
  expect(comments).toHaveLength(1);
  expect(comments[0]).toMatchObject({ fullName: "octo/api", number: 9 });
  expect(comments[0]?.body).toContain("ocra could not review `aaaaaaa`");
  expect(comments[0]?.body).toContain("[Live](https://console.test/live)");
  expect(comments[0]?.body).toContain("`@ocra-cloud review`");
});

it("names the missing or refused key as the reason", async () => {
  const none = await setUp();
  await settle(none.source, none.ref, "review_failed", new Date());
  expect(none.comments[0]?.body).toContain("the account has no model key");
  await resetDb();
  const refused = await setUp([{ provider: "anthropic", checkStatus: "invalid" }]);
  await settle(refused.source, refused.ref, "review_failed", new Date());
  expect(refused.comments[0]?.body).toContain("anthropic refused the account's key");
});

it("says nothing on a failure that will be tried again", async () => {
  const { source, ref, comments } = await setUp();
  await settle(source, { ...ref, attempts: 1 }, "clone_failed", new Date());
  expect(comments).toEqual([]);
});

it("tells a clone failure apart from a review that stopped", () => {
  const facts = { head: HEAD, console: null, keys: 1, refusedKey: null };
  expect(stopText("clone_failed", facts)).toContain("could not clone the repository");
  expect(stopText("daily_limit", facts)).toContain("runs again after 00:00 UTC");
});
