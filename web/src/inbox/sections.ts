import {
  type CodePlatformKind,
  matchesPullFilters,
  type PullFilters,
  type PullItem,
  type PullStage,
  type PullsChange,
  type PullView,
  pullsByView,
} from "../../../src/shared/index.js";
import { withReadiness } from "../pull/readiness-observed.js";

type PlatformPulls = {
  platform: CodePlatformKind;
  host: string;
  linked: boolean;
  failed: boolean;
  more: boolean;
  pulls: PullItem[];
};
export type InboxAnswer = { platforms: PlatformPulls[] } & Partial<PullsChange>;
export type Row = PullItem & { host: string; platform: CodePlatformKind };

/** Open pull requests of others asking the user's review: the count the tab's title carries. */
export const reviewAsked = (rows: Row[]): number =>
  rows.filter(
    (r) =>
      r.state === "open" && !r.draft && r.roles.includes("reviewer") && !r.roles.includes("author"),
  ).length;

export type Filters = { text: string; repo: string };

const matches = (r: Row, f: Filters) => {
  if (f.repo && `${r.host}/${r.repo}` !== f.repo) return false;
  const needle = f.text.trim().toLowerCase();
  return (
    !needle || `${r.repo}#${r.number} ${r.title} ${r.author ?? ""}`.toLowerCase().includes(needle)
  );
};

export const rowsOf = (answer: InboxAnswer): Row[] =>
  answer.platforms.flatMap((p) =>
    p.pulls.flatMap((pull) => {
      const current = withReadiness(pull, p.platform, answer.changedAt);
      return current ? [{ ...current, host: p.host, platform: p.platform }] : [];
    }),
  );

/** A section of the inbox: one of the account's views, or one group of the inbox grouped by status. */
export type ShownSection = { key: string; title: string; rows: Row[]; view?: PullView };

/** The views that are not hidden, in their order, each with the rows it shows (`pullsByView`). */
export function inboxSections(rows: Row[], f: Filters, views: PullView[]): ShownSection[] {
  const shown = views.filter((view) => !view.hidden);
  const byView = pullsByView(shown, rows, Date.now());
  return shown.map((view, i) => ({
    key: `view:${view.id}`,
    title: view.name,
    rows: stacksTogether((byView[i] ?? []).filter((r) => matches(r, f))),
    view,
  }));
}

/** How the inbox is sectioned: by the account's views, or by what each pull request waits for. */
export type InboxGrouping = "views" | "status";

const STAGE_TITLES: [PullStage, string][] = [
  ["needs_you", "Needs you"],
  ["fixing", "ocra is fixing"],
  ["ready", "Ready to merge"],
  ["waiting", "Waiting on others"],
  ["merged", "Merged this week"],
];

/** The groups by status that hold a pull request, in their order, each with its rows. */
export function statusSections(rows: Row[], f: Filters): ShownSection[] {
  return STAGE_TITLES.map(([stage, title]) => ({
    key: `stage:${stage}`,
    title,
    rows: stacksTogether(rows.filter((r) => r.standing.stage === stage && matches(r, f))),
  })).filter((s) => s.rows.length > 0);
}

const stackKey = (r: Row) => (r.stack ? `${r.host}:${r.stack.id}` : null);

/** The rows with each stack's pulls side by side, bottom first, where its first one stood. */
export function stacksTogether(rows: Row[]): Row[] {
  const placed = new Set<string>();
  return rows.flatMap((r) => {
    const key = stackKey(r);
    if (key === null) return [r];
    if (placed.has(key)) return [];
    placed.add(key);
    return rows
      .filter((other) => stackKey(other) === key)
      .sort((x, y) => (x.stack?.position ?? 0) - (y.stack?.position ?? 0));
  });
}

/** Whether a row opens, continues or closes a run of its stack's rows; null outside a run. */
export function stackRun(rows: Row[], i: number): { first: boolean; last: boolean } | null {
  const key = rows[i] && stackKey(rows[i]);
  if (!key) return null;
  const before = rows[i - 1] !== undefined && stackKey(rows[i - 1] as Row) === key;
  const after = rows[i + 1] !== undefined && stackKey(rows[i + 1] as Row) === key;
  return before || after ? { first: !before, last: !after } : null;
}

/** Every repository with a pull in the inbox, by its platform host. */
export const reposOf = (rows: Row[]) =>
  [...new Set(rows.map((r) => `${r.host}/${r.repo}`))].sort((a, b) => a.localeCompare(b));

/** Whether a pull belongs in a section: the server's rule (src/shared/pulls.ts). */
export const matchesView = (r: Row, f: PullFilters): boolean =>
  matchesPullFilters(r, f, Date.now());
