import { Hono } from "hono";
import { type DeepHealth, deepHealth } from "./deep-health.js";
import { apiError } from "./http.js";
import type { AppEnv } from "./types.js";

// /api/health answers without reading anything, naming the commit it was
// built from where the deploy set it: deploys and container
// health checks call it, and on the Free plan D1's rows are a daily quota
// shared by every account (audit C1). ?deep=1 reads the database: that it
// answers, that this build's migrations are applied, and on a host whose
// remote runners report in, that one did lately. Limited per address like
// a device lookup, so a loop cannot spend the quota.

export function healthRoute(options: { runners: boolean }) {
  const route = new Hono<AppEnv>();
  route.get("/", async (c) => {
    if (c.req.query("deep") !== "1")
      return c.json(c.env.COMMIT ? { ok: true, commit: c.env.COMMIT } : { ok: true });
    const { success } = await c.env.DEVICE_LOOKUPS.limit({ key: `health:${c.var.clientAddress}` });
    if (!success) {
      c.header("retry-after", "60");
      return apiError(c, "slow_down", {}, 429);
    }
    const body = await deepHealth(c.var.db, options.runners, new Date());
    return c.json(body satisfies DeepHealth, body.ok ? 200 : 503);
  });
  return route;
}
