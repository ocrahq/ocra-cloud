import { MAX_FIX_INSTRUCTIONS } from "@open-cr-agent/cloud-contract";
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
  MAX_SHIP_ROUNDS,
  SHIP_LEVELS,
  SHIP_MINE,
  SHIP_MODES,
  type ShipAdminView,
  type ShipRepoView,
  type ShipSettingsView,
} from "../shared/index.js";
import type { AppEnv } from "../types.js";
import { MAX_REVIEW_REPOS } from "./enroll.js";
import { shipRepoView } from "./ship.js";
import { administered, administers } from "./ship-admin.js";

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
    mergeMine: z.boolean(),
    /** Levels for repositories the account enrolled, by id, as the setup's last step sets them. */
    repos: z
      .record(z.string().max(64), z.enum(SHIP_LEVELS))
      .refine((r) => Object.keys(r).length <= MAX_REVIEW_REPOS, "too many repositories"),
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
    rounds: z.number().int().min(1).max(MAX_SHIP_ROUNDS),
    merge: z.boolean(),
    instructions: z.string().max(MAX_FIX_INSTRUCTIONS).nullable(),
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
  mergeMine: row?.mergeMine ?? false,
});

const shipChanged = (r: Row<"reviewRepos">) =>
  auditRow("auto_review.ship_changed", {
    repo: r.fullName,
    level: r.shipLevel,
    runsFor: r.shipRunsFor?.length ?? null,
    excluded: r.shipExcluded?.length ?? 0,
    rounds: r.shipRounds,
    merge: r.shipMerge,
    instructions: !!r.shipInstructions,
  });

const readSettings = (c: Context<AppEnv>) => c.var.data.findOne("shipSettings", {});
const where = (c: Context<AppEnv>) => ({ data: c.var.data, env: c.env, url: c.req.url });

export function shipRoute() {
  const route = new Hono<AppEnv>();

  route.get("/ship", requireSession(), async (c) =>
    c.json(settingsView(await readSettings(c)) satisfies ShipSettingsView),
  );

  route.get("/ship/admin", requireSession(["web"]), perMinute("platform"), async (c) => {
    const repos = await c.var.data.find("reviewRepos", {}, MAX_REVIEW_REPOS);
    const admin = await administered(where(c), repos);
    return c.json({ repos: Object.fromEntries(admin) } satisfies ShipAdminView);
  });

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
        mergeMine: body.mergeMine ?? before.mergeMine,
      };
      const row = {
        mode: after.mode,
        newRepos: after.newRepos,
        mine: after.mine,
        fixFindings: after.custom.findings,
        fixChecks: after.custom.checks,
        fixDrafts: after.custom.drafts,
        mergeMine: after.mergeMine,
        updatedAt: now,
        ...(body.setUp && !before.setUp ? { setUpAt: now } : {}),
      };
      const moved = after.mode !== before.mode;
      const merging = after.mergeMine !== before.mergeMine;
      const chose = after.newRepos !== before.newRepos || after.mine !== before.mine;
      const levels = body.repos ?? {};
      // A repository removed since the setup read the list is left out.
      const relevel = (
        await Promise.all(Object.keys(levels).map((id) => c.var.data.get("reviewRepos", id)))
      ).filter((r): r is Row<"reviewRepos"> => !!r && levels[r.id] !== r.shipLevel);
      const admin = await administered(where(c), relevel);
      if (relevel.some((r) => !admin.get(r.id))) return apiError(c, "forbidden_for_session");
      await c.var.data.batch((w) => [
        ...relevel.flatMap((r) => {
          const shipLevel = levels[r.id] ?? r.shipLevel;
          return [
            w.update("reviewRepos", r.id, { shipLevel }),
            w.insert("auditEvents", shipChanged({ ...r, shipLevel })),
          ];
        }),
        w.upsert("shipSettings", row, ["accountId"]),
        ...(moved
          ? [w.insert("auditEvents", auditRow("ship.mode_changed", { mode: after.mode }))]
          : []),
        ...(merging
          ? [w.insert("auditEvents", auditRow("ship.merge_mine_changed", { on: after.mergeMine }))]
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
      if (!(await administers(where(c), repo))) return apiError(c, "forbidden_for_session");
      const runsFor = body.runsFor === undefined ? repo.shipRunsFor : body.runsFor;
      const changes = {
        shipLevel: body.level ?? repo.shipLevel,
        shipChecks: body.checks ?? repo.shipChecks,
        shipConflicts: body.conflicts ?? repo.shipConflicts,
        shipDrafts: body.drafts ?? repo.shipDrafts,
        shipRunsFor: runsFor && distinct(runsFor),
        shipExcluded: distinct(body.excluded ?? repo.shipExcluded ?? []),
        shipRounds: body.rounds ?? repo.shipRounds,
        shipMerge: body.merge ?? repo.shipMerge,
        shipInstructions:
          body.instructions === undefined
            ? repo.shipInstructions
            : body.instructions?.trim() || null,
      };
      const kept = { ...repo, ...changes };
      await c.var.data.batch((w) => [
        w.update("reviewRepos", repo.id, changes),
        w.insert("auditEvents", shipChanged(kept)),
      ]);
      return c.json(shipRepoView(kept) satisfies ShipRepoView);
    },
  );

  return route;
}
