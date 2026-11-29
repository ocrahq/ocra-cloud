import { type Context, Hono } from "hono";
import { z } from "zod";
import { auditRow } from "../audit.js";
import type { Row } from "../db/scoped.js";
import { apiError, jsonBody } from "../http.js";
import { perMinute } from "../rate.js";
import { requireSession } from "../session.js";
import {
  DEFAULT_SHIP_LEVEL,
  MAX_SHIP_PEOPLE,
  SHIP_LEVELS,
  SHIP_MINE,
  SHIP_MODES,
  type ShipRepoView,
  type ShipSettingsView,
} from "../shared/index.js";
import type { AppEnv } from "../types.js";

// Ship mode's settings (src/shared/ship.ts): the account's mode, what its
// setup chose, and each enrolled repository's level and people lists. What
// the fix loop does with them is ./ship.ts.

const settingsBody = z
  .object({
    mode: z.enum(SHIP_MODES),
    /** Sent when the setup finishes: from then on the ocra eyes switch straight away. */
    setUp: z.literal(true),
    newRepos: z.enum(SHIP_LEVELS),
    mine: z.enum(SHIP_MINE),
    custom: z
      .object({ findings: z.boolean(), checks: z.boolean(), drafts: z.boolean() })
      .partial()
      .strict(),
  })
  .partial()
  .strict();

const login = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[\w.-]+$/, "a login");
const logins = z.array(login).max(MAX_SHIP_PEOPLE);

const repoBody = z
  .object({
    level: z.enum(SHIP_LEVELS),
    checks: z.boolean(),
    conflicts: z.boolean(),
    drafts: z.boolean(),
    runsFor: logins.nullable(),
    excluded: logins,
  })
  .partial()
  .strict();

/** The logins once each, as first written, whatever their case. */
function distinct(list: readonly string[]): string[] {
  const seen = new Set<string>();
  return list.filter((l) => {
    const key = l.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const settingsView = (row: Row<"shipSettings"> | undefined): ShipSettingsView => ({
  mode: row?.mode ?? "classic",
  setUp: !!row?.setUpAt,
  newRepos: row?.newRepos ?? DEFAULT_SHIP_LEVEL,
  mine: row?.mine ?? "repository",
  custom: {
    findings: row?.fixFindings ?? true,
    checks: row?.fixChecks ?? true,
    drafts: row?.fixDrafts ?? false,
  },
});

export const shipRepoView = (r: Row<"reviewRepos">): ShipRepoView => ({
  level: r.shipLevel,
  checks: r.shipChecks,
  conflicts: r.shipConflicts,
  drafts: r.shipDrafts,
  runsFor: r.shipRunsFor,
  excluded: r.shipExcluded ?? [],
});

const readSettings = (c: Context<AppEnv>) => c.var.data.findOne("shipSettings", {});

export function shipRoute() {
  const route = new Hono<AppEnv>();

  route.get("/ship", requireSession(), async (c) =>
    c.json(settingsView(await readSettings(c)) satisfies ShipSettingsView),
  );

  route.put(
    "/ship",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(settingsBody),
    async (c) => {
      const body = c.req.valid("json");
      const before = settingsView(await readSettings(c));
      const now = new Date();
      const after: ShipSettingsView = {
        mode: body.mode ?? before.mode,
        setUp: before.setUp || body.setUp === true,
        newRepos: body.newRepos ?? before.newRepos,
        mine: body.mine ?? before.mine,
        custom: {
          findings: body.custom?.findings ?? before.custom.findings,
          checks: body.custom?.checks ?? before.custom.checks,
          drafts: body.custom?.drafts ?? before.custom.drafts,
        },
      };
      const row = {
        mode: after.mode,
        newRepos: after.newRepos,
        mine: after.mine,
        fixFindings: after.custom.findings,
        fixChecks: after.custom.checks,
        fixDrafts: after.custom.drafts,
        updatedAt: now,
        ...(body.setUp && !before.setUp ? { setUpAt: now } : {}),
      };
      const moved = after.mode !== before.mode;
      const chose = after.newRepos !== before.newRepos || after.mine !== before.mine;
      await c.var.data.batch((w) => [
        w.upsert("shipSettings", row, ["accountId"]),
        ...(moved
          ? [w.insert("auditEvents", auditRow("ship.mode_changed", { mode: after.mode }))]
          : []),
        ...(chose
          ? [
              w.insert(
                "auditEvents",
                auditRow("ship.settings_changed", { newRepos: after.newRepos, mine: after.mine }),
              ),
            ]
          : []),
      ]);
      return c.json(after satisfies ShipSettingsView);
    },
  );

  route.put(
    "/repos/:id/ship",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(repoBody),
    async (c) => {
      const body = c.req.valid("json");
      const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
      if (!repo) return apiError(c, "not_found");
      const runsFor = body.runsFor === undefined ? repo.shipRunsFor : body.runsFor;
      const changes = {
        shipLevel: body.level ?? repo.shipLevel,
        shipChecks: body.checks ?? repo.shipChecks,
        shipConflicts: body.conflicts ?? repo.shipConflicts,
        shipDrafts: body.drafts ?? repo.shipDrafts,
        shipRunsFor: runsFor && distinct(runsFor),
        shipExcluded: distinct(body.excluded ?? repo.shipExcluded ?? []),
      };
      const kept = { ...repo, ...changes };
      await c.var.data.batch((w) => [
        w.update("reviewRepos", repo.id, changes),
        w.insert(
          "auditEvents",
          auditRow("auto_review.ship_changed", {
            repo: repo.fullName,
            level: kept.shipLevel,
            runsFor: kept.shipRunsFor?.length ?? null,
            excluded: kept.shipExcluded.length,
          }),
        ),
      ]);
      return c.json(shipRepoView(kept) satisfies ShipRepoView);
    },
  );

  return route;
}
