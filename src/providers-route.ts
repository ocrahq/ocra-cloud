import { Hono } from "hono";
import { catalogOf } from "./catalog.js";
import type { AppEnv } from "./types.js";

/**
 * GET /api/providers: the providers and paths the gateway forwards, for the
 * web app and the CLI. It needs no session and changes only with a deploy,
 * so a browser keeps it an hour instead of asking the server on every page
 * (audit C1). A provider whose key the server holds says so; the key never
 * leaves it.
 */
export const providersRoute = new Hono<AppEnv>().get("/", (c) =>
  c.json(
    {
      providers: catalogOf(c.env).entries.map(([name, p]) => ({
        name,
        label: p.label,
        group: p.group,
        base: p.base,
        paths: p.routes.map((r) => (typeof r.path === "string" ? r.path : r.path.source)),
        ...(p.effort ? { effort: p.effort } : {}),
        ...(p.prices ? { prices: p.prices } : {}),
        ...(p.sharedKey ? { managed: true } : {}),
      })),
    },
    200,
    { "cache-control": "public, max-age=3600" },
  ),
);
