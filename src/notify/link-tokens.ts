import { hmacHex, randomToken, sha256Hex } from "../crypto.js";

// The two links an email carries, opened without signing in: confirming an
// added address or Slack member, whose direct message carries the same link
// (a random token, kept only as its hash, for a day), and
// unsubscribing it (signed, never expiring, one per channel). Each names
// its account and channel, so the lookup goes through scoped() like any
// other. A GET only shows a button: mail scanners open links, and must not
// confirm or unsubscribe by doing so; the button, or a mail client's
// one-click unsubscribe (RFC 8058), POSTs to the same address.

const ID = "[A-Za-z0-9-]{1,64}";

const TOKEN = new RegExp(`^(${ID})\\.(${ID})\\.([A-Za-z0-9_-]{32,128})$`);

export type Parts = { accountId: string; channelId: string; secret: string };

export function partsOf(token: string | undefined): Parts | undefined {
  const m = token?.match(TOKEN);
  return m ? { accountId: m[1] ?? "", channelId: m[2] ?? "", secret: m[3] ?? "" } : undefined;
}

/** A new confirmation token for the channel, and the hash to keep. */
export async function confirmToken(accountId: string, channelId: string) {
  const secret = randomToken("");
  return { token: `${accountId}.${channelId}.${secret}`, hash: await sha256Hex(secret) };
}

export const unsubscribeMac = (key: string, accountId: string, channelId: string) =>
  hmacHex(key, `ocra-unsubscribe:v1|${accountId}|${channelId}`);

export async function unsubscribeUrl(
  out: { linkSecret: string; origin: string },
  accountId: string,
  channelId: string,
): Promise<string> {
  const mac = await unsubscribeMac(out.linkSecret, accountId, channelId);
  return linkUrl(out.origin, "unsubscribe", `${accountId}.${channelId}.${mac}`);
}

export const linkUrl = (origin: string, what: "confirm" | "unsubscribe", token: string) =>
  `${origin}/api/email/${what}?t=${encodeURIComponent(token)}`;
