import { audit } from "../audit.js";
import type { Row, Scoped } from "../db/scoped.js";
import { openAtHead } from "../pull/open-findings.js";
import {
  MAX_DAILY_FIX_REQUESTS,
  MAX_MEND_REQUEST,
  SHIP_SEVERITIES,
  shipOptedOut,
} from "../shared/index.js";
import { FIXING_LABEL } from "./fix-label.js";
import { pullIsOpen } from "./mend-checks.js";
import { MEND_DEBOUNCE_MS } from "./mend-round.js";
import { fixPolicy, roundsSpent, type ShipReader } from "./ship.js";

// Ship mode's step after a review: where the pull request's policy fixes
// findings unasked, the review's open critical findings and warnings are
// asked of its fix loop, as `@ocra-cloud fix` would ask them. Suggestions stay
// for people. The loop's round commits, the new head is reviewed again,
// and this asks again, until nothing is left or the loop's own caps end it.

/** A finding Ship fixes unasked. */
export const severe = (f: Row<"findings">) =>
  (SHIP_SEVERITIES as readonly string[]).includes(f.severity) && !f.lowConfidence;

/**
 * Asks the loop to fix what the reviews of `head` found, as the review
 * names its repository (`repository`); how many findings
 * it asked. Nothing for an older head, a closed or paused pull request, a
 * draft the policy leaves alone, a description that opts out, or a loop a
 * person stopped, whose caps ended it or that ran the rounds the repository
 * lets Ship start, which waits for a person to ask.
 */
export async function shipReviewed(
  reader: ShipReader,
  data: Scoped,
  repo: Row<"reviewRepos">,
  pull: { number: number; head: string; repository: string },
  kick: () => void,
  now: Date,
): Promise<number> {
  const { number, head } = pull;
  if (repo.paused) return 0;
  const flow = await data.findOne("pullFlows", { reviewRepoId: repo.id, number });
  const author = flow ? { id: flow.authorId, login: flow.author } : null;
  const policy = await fixPolicy(reader.db, data, repo, number, { author });
  if (!policy.findings || (flow?.draft && !policy.drafts)) return 0;
  if (await data.findOne("pausedPulls", { reviewRepoId: repo.id, number })) return 0;
  if (!(await pullIsOpen(data, repo.id, number))) return 0;
  const loop = (await data.mends.forPull(repo.id, number))?.job;
  if (loop && (loop.stop || loop.error === "stopped" || loop.outcome === "stopped")) return 0;
  if (roundsSpent(repo, loop?.loop)) return 0;
  const platform = reader.platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
  const bot = platform && reader.bots ? await reader.bots.forRepo(repo).catch(() => null) : null;
  if (!platform || !bot) return 0;
  const facts = await platform.mergeStatus.facts(bot.token, repo.fullName, number);
  if (facts?.head !== head || shipOptedOut(facts.description)) return 0;
  const { open } = await openAtHead(data, {
    prRepository: pull.repository,
    prNumber: number,
    prHeadSha: head,
  });
  const wanted = open.filter(severe).slice(0, MAX_MEND_REQUEST);
  if (wanted.length === 0) return 0;
  const { queued } = await data.mends.request(
    { reviewRepoId: repo.id, number },
    wanted.map((f) => ({ findingId: f.id, fingerprint: f.fingerprint })),
    MAX_DAILY_FIX_REQUESTS,
    new Date(now.getTime() + MEND_DEBOUNCE_MS),
    now,
  );
  if (queued === 0) return 0;
  await audit(data, "pull.ship_fix_requested", {
    pull: `${repo.fullName}#${number}`,
    findings: queued,
  });
  kick();
  const labeled = await platform.actions.addLabels(bot.token, repo.fullName, number, [
    FIXING_LABEL,
  ]);
  if (labeled === "done") await data.mends.labeled(repo.id, number);
  return queued;
}
