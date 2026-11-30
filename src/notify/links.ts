import { Hono } from "hono";
import { sameText, sha256Hex } from "../crypto.js";
import { scoped } from "../db/scoped.js";
import { apiError } from "../http.js";
import type { AppEnv } from "../types.js";
import { partsOf, unsubscribeMac } from "./link-tokens.js";

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`;

const button = (label: string) =>
  `<form method="post"><button type="submit">${label}</button></form>`;

export const emailLinks = new Hono<AppEnv>();

emailLinks.use(async (c, next) => {
  const { success } = await c.env.DEVICE_LOOKUPS.limit({ key: `email:${c.var.clientAddress}` });
  if (!success) return apiError(c, "slow_down", {}, 429);
  await next();
});

emailLinks.get("/confirm", (c) => {
  if (!partsOf(c.req.query("t"))) return apiError(c, "unknown_or_expired");
  return c.html(
    page(
      "Confirm notifications",
      `<p>ocra will send notifications about an account's reviews here.</p>${button("Confirm")}`,
    ),
  );
});

emailLinks.post("/confirm", async (c) => {
  const parts = partsOf(c.req.query("t"));
  if (!parts) return apiError(c, "unknown_or_expired");
  const data = scoped(c.var.db, parts.accountId);
  const ok = await data.notify.confirm(parts.channelId, await sha256Hex(parts.secret), new Date());
  if (!ok) return apiError(c, "unknown_or_expired");
  return c.html(page("Confirmed", "<p>ocra's notifications now come here.</p>"));
});

emailLinks.get("/unsubscribe", (c) => {
  if (!partsOf(c.req.query("t"))) return apiError(c, "unknown_or_expired");
  return c.html(
    page(
      "Unsubscribe",
      `<p>This address will get no more email from this ocra account.</p>${button("Unsubscribe")}`,
    ),
  );
});

/** Removes the channel. A link of a channel already gone answers the same, so it can be clicked twice. */
emailLinks.post("/unsubscribe", async (c) => {
  const parts = partsOf(c.req.query("t"));
  const expected =
    parts && (await unsubscribeMac(c.env.SESSION_SECRET, parts.accountId, parts.channelId));
  if (!parts || !expected || !sameText(expected, parts.secret)) {
    return apiError(c, "unknown_or_expired");
  }
  const data = scoped(c.var.db, parts.accountId);
  const channel = await data.get("notifyChannels", parts.channelId);
  if (channel?.kind === "email") {
    await data.remove("notifyChannels", channel.id);
    await data.deliveries.drop([channel.id]);
  }
  return c.html(page("Unsubscribed", "<p>This address gets no more email from this account.</p>"));
});
