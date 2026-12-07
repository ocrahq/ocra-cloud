import type { AppBindings } from "../bindings.js";
import { decryptWithAny, encryptSecret, type MasterKeys, platformTokenBinding } from "../crypto.js";
import type { Scoped } from "../db/scoped.js";
import { masterKeys } from "../keyring.js";
import type { CodePlatform, LinkedUser, TokenAnswer } from "./platform.js";

// The account's token on each code platform: stored when the user connects
// it (for GitHub, at sign-in), refreshed when it expires, dropped when
// the platform refuses its grant. Never logged, answered or exported.

type Tokens = { access: string; refresh?: string };
type Keys = Pick<AppBindings, "MASTER_KEY" | "MASTER_KEY_PREVIOUS">;

const binding = (accountId: string, p: CodePlatform) =>
  platformTokenBinding(accountId, p.kind, p.host);
const after = (now: number, seconds: number | undefined) =>
  typeof seconds === "number" ? new Date(now + seconds * 1000) : null;
/** A minute's margin, so a call does not start with a token about to lapse. */
const MARGIN_MS = 60_000;

/**
 * Stores the platform's answer, replacing the account's previous token
 * there, with the id and login of the user it is of when the caller read
 * them (a refresh keeps the ones stored).
 */
export async function saveToken(
  data: Scoped,
  env: Pick<Keys, "MASTER_KEY">,
  platform: CodePlatform,
  answer: TokenAnswer,
  now = Date.now(),
  user?: LinkedUser,
): Promise<void> {
  if (!answer.access_token) return;
  const tokens: Tokens = {
    access: answer.access_token,
    ...(answer.refresh_token ? { refresh: answer.refresh_token } : {}),
  };
  const sealed = await encryptSecret(
    env.MASTER_KEY,
    JSON.stringify(tokens),
    binding(data.accountId, platform),
  );
  const row = {
    platform: platform.kind,
    host: platform.host,
    ...sealed,
    accessExpiresAt: after(now, answer.expires_in),
    refreshExpiresAt: after(now, answer.refresh_token_expires_in),
    ...(user !== undefined ? { userId: user.id, login: user.login } : {}),
    // A new token may be another user's: no listing of theirs vouched for the inbox's index yet.
    pullsVerifiedAt: null,
  };
  await data.batch((w) => [w.upsert("platformLinks", row, ["accountId", "platform", "host"])]);
}

type Link = { wrappedKey: string; ciphertext: string };

async function open(keys: MasterKeys, data: Scoped, p: CodePlatform, link: Link) {
  try {
    return JSON.parse(await decryptWithAny(keys, link, binding(data.accountId, p))) as Tokens;
  } catch {
    return null;
  }
}

type Access = { token: string; linked: true } | { token: null; linked: boolean };

/** The usable token, and whether a failed refresh left the link intact. */
export async function platformAccess(
  data: Scoped,
  env: Keys,
  platform: CodePlatform,
  now = Date.now(),
): Promise<Access> {
  const where = { platform: platform.kind, host: platform.host };
  const keys = masterKeys(env);
  const unlinked = { token: null, linked: false } as const;
  const row = await data.findOne("platformLinks", where);
  if (!row) return unlinked;
  const tokens = await open(keys, data, platform, row);
  if (!tokens) return unlinked;
  if (!row.accessExpiresAt || row.accessExpiresAt.getTime() > now + MARGIN_MS) {
    return { token: tokens.access, linked: true };
  }
  if (!tokens.refresh) return unlinked;
  const answer = await platform.refresh(tokens.refresh);
  if (answer.outcome === "refreshed") {
    await saveToken(data, env, platform, answer.tokens, now);
    return { token: answer.tokens.access_token, linked: true };
  }
  if (answer.outcome === "refused") {
    await data.removeWhere("platformLinks", { ...where, ciphertext: row.ciphertext });
  }
  // A concurrent refresh can have used this single-use grant and stored the new pair.
  const latest = await data.findOne("platformLinks", where);
  if (!latest) return unlinked;
  if (
    latest.ciphertext !== row.ciphertext &&
    (!latest.accessExpiresAt || latest.accessExpiresAt.getTime() > now + MARGIN_MS)
  ) {
    const fresh = await open(keys, data, platform, latest);
    if (fresh) return { token: fresh.access, linked: true };
  }
  return { token: null, linked: true };
}

/** The account's usable access token, refreshed first when it is about to expire. */
export async function accessToken(
  data: Scoped,
  env: Keys,
  platform: CodePlatform,
  now?: number,
): Promise<string | null> {
  return (await platformAccess(data, env, platform, now)).token;
}
