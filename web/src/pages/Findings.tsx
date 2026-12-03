import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  DecisionStatus,
  DismissReason,
  FindingRule,
  FindingStatus,
  Severity,
  Verification,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { useCached } from "../cache.js";
import { DISMISS_REASONS, reasonLabel } from "../dismiss-reasons.js";
import { FindingReactions } from "../finding-reactions.js";
import { ruleName } from "../finding-rule.js";
import { FINDING_STATUS_NAME, FindingStanding } from "../finding-status.js";
import { FindingsEmpty } from "../findings-empty.js";
import { type Issue, idsOf, issuesOf, Repeats } from "../findings-repeats.js";
import { ago } from "../format.js";
import { useListCursor } from "../list-cursor.js";
import { FilterMenu } from "../list-filter.js";
import { usePageCommands } from "../page-commands.js";
import { RepoPath } from "../repo-path.js";
import { Link, searchParam } from "../router.js";
import { SeverityBadge } from "../severity.js";
import { StackTable } from "../stack-table.js";
import { useToast } from "../toast.js";
import { LoadError, Loading, PageHead, Seg, useAction } from "../ui.js";
import { findingPath } from "./finding-target.js";
import { findingsCommands } from "./findings-commands.js";
import { filterDimensions } from "./findings-filters.js";

// Every shared finding of the account, across its reviews: filter them,
// mark them fixed, dismiss them with a reason (and remember them for the
// repository), or open them again. Every text is plain text: findings
// quote untrusted code.

type Listed = {
  id: string;
  reviewId: string;
  repoHash: string;
  repo: string;
  name: string | null;
  /** The pull request the review was of, if any. */
  prNumber: number | null;
  fingerprint: string;
  reviewer: string;
  severity: Severity;
  category: string | null;
  verification: Verification | null;
  file: string;
  lineStart: number | null;
  lineEnd: number | null;
  title: string;
  status: FindingStatus;
  reason: DismissReason | null;
  note: string | null;
  decidedAt: string | null;
  thumbsUp: number;
  thumbsDown: number;
  rule: FindingRule;
  createdAt: string;
};
type Page = { findings: Listed[]; next: string | null; statuses: Record<FindingStatus, number> };

type StatusFilter = FindingStatus | "all";
export type Filters = {
  status: StatusFilter;
  severity: Severity | "";
  verification: Verification | "none" | "";
  repo: string;
  /** "<kind>:<id>", "none" or "" for any. */
  rule: string;
};

function query(f: Filters, after?: string): string {
  const q = new URLSearchParams();
  if (f.status !== "all") q.set("status", f.status);
  if (f.severity) q.set("severity", f.severity);
  if (f.verification) q.set("verification", f.verification);
  if (f.repo) q.set("repo", f.repo);
  if (f.rule) q.set("rule", f.rule);
  if (after) q.set("after", after);
  const s = q.toString();
  return s ? `?${s}` : "";
}

const STATUSES: StatusFilter[] = ["open", "fixed", "dismissed", "all"];
const SEVERITIES: Severity[] = ["critical", "warning", "suggestion"];
const pick = <T extends string>(raw: string | null, from: readonly T[], fallback: T): T =>
  from.find((v) => v === raw) ?? fallback;

/** The filters a link asked for (a number on Insights), open findings otherwise. */
function linkedFilters(): Filters {
  return {
    status: pick(searchParam("status"), STATUSES, "open"),
    severity: pick(searchParam("severity"), SEVERITIES, ""),
    verification: "",
    repo: "",
    rule: "",
  };
}

const lines = (f: Listed) =>
  f.lineStart === null
    ? ""
    : f.lineEnd !== null && f.lineEnd !== f.lineStart
      ? `:${f.lineStart}-${f.lineEnd}`
      : `:${f.lineStart}`;

type Decision = { status: DecisionStatus; reason?: DismissReason; note?: string };

export function decided(page: Page, ids: Set<string>, shown: StatusFilter, d: Decision): Page {
  const statuses = { ...page.statuses };
  const findings: Listed[] = [];
  for (const f of page.findings) {
    if (!ids.has(f.id) || f.status === d.status) {
      findings.push(f);
      continue;
    }
    statuses[f.status]--;
    statuses[d.status]++;
    if (shown !== "all" && shown !== d.status) continue;
    const open = d.status === "open";
    findings.push({
      ...f,
      status: d.status,
      reason: open ? null : (d.reason ?? null),
      note: open ? null : (d.note ?? null),
      decidedAt: open ? null : new Date().toISOString(),
    });
  }
  return { ...page, findings, statuses };
}

const STATUS_DONE: Record<DecisionStatus, string> = {
  open: "reopened",
  fixed: "marked fixed",
  dismissed: "dismissed",
};

/** Who found it, in what category, how it was checked and the rule it names; a category the reviewer is named after once. */
const notes = (f: Listed) =>
  [
    f.reviewer,
    f.category === f.reviewer ? null : f.category,
    f.verification,
    f.rule && ruleName(f.rule),
  ]
    .filter(Boolean)
    .join(" · ");

const rowClass = (selected: boolean, current: boolean) =>
  [selected && "selected", current && "is-current"].filter(Boolean).join(" ") || undefined;

export function Findings(props: {
  /** Whether this server runs reviews itself, whose findings need no sharing. */
  runner?: boolean;
}) {
  const [filters, setFilters] = useState<Filters>(linkedFilters);
  const path = `/findings${query(filters)}`;
  const { data, error, reload, change } = useCached(path, () => api<Page>(path));
  const [more, setMore] = useState<{ for: Page; rows: Listed[]; next: string | null }>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState<DismissReason>("false_positive");
  const [note, setNote] = useState("");
  const [remember, setRemember] = useState(false);
  const toast = useToast();

  const extra = more && more.for === data ? more : undefined;
  const rows = [...(data?.findings ?? []), ...(extra?.rows ?? [])];
  const next = extra ? extra.next : (data?.next ?? null);
  const repos = [...new Map(rows.map((r) => [r.repoHash, r.name ?? r.repo])).entries()];

  const loadMore = useAction(async () => {
    if (!data || !next) return;
    const page = await api<Page>(`/findings${query(filters, next)}`);
    setMore({ for: data, rows: [...(extra?.rows ?? []), ...page.findings], next: page.next });
  });
  const decide = useAction((body: object) =>
    api<{ changed: number; remembered: number; memoryFull?: boolean }>("/findings/decide", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

  const set = (change: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...change }));
    setSelected(new Set());
    cursor.reset();
  };
  const toggle = (ids: string[]) =>
    setSelected((s) => {
      const n = new Set(s);
      const on = ids.every((id) => n.has(id));
      for (const id of ids) {
        if (on) n.delete(id);
        else n.add(id);
      }
      return n;
    });
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const issues = issuesOf(rows);
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  const showRuns = (id: string) =>
    setShown((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const apply = async (status: DecisionStatus, ids = [...selected]) => {
    if (ids.length === 0) return;
    const body =
      status === "dismissed"
        ? { ids, status, reason, ...(note.trim() ? { note: note.trim() } : {}), remember }
        : { ids, status };
    // Open findings only: what a dismissal remembered stays remembered.
    const undoable =
      !(status === "dismissed" && remember) &&
      ids.every((id) => rows.find((r) => r.id === id)?.status === "open");
    const undo = change((page) => decided(page, new Set(ids), filters.status, body));
    const answer = await decide.run(body);
    if (!answer) {
      undo();
      return;
    }
    const memory =
      answer.remembered > 0 ? `, ${answer.remembered} remembered for their repository` : "";
    const full = answer.memoryFull ? " (a repository's memory is full; forget some first)" : "";
    toast(
      `${answer.changed} ${STATUS_DONE[status]}${memory}${full}`,
      "success",
      undoable && status !== "open"
        ? { label: "Undo", run: () => void apply("open", ids) }
        : undefined,
    );
    setSelected(new Set());
    setNote("");
    reload();
  };

  const table = useRef<HTMLTableSectionElement>(null);
  const reasonBox = useRef<HTMLSelectElement>(null);
  const cursor = useListCursor(issues.length, table);
  usePageCommands(
    "These findings",
    findingsCommands({
      row: issues[cursor.current] && {
        ...(issues[cursor.current] as Issue<Listed>).latest,
        ids: idsOf(issues[cursor.current] as Issue<Listed>),
      },
      selected,
      move: cursor.move,
      toggle: (ids) => {
        toggle(ids);
        cursor.show();
      },
      markFixed: (ids) => void apply("fixed", ids),
      dismiss: (ids) => {
        setSelected(new Set(ids));
        // The bar with the reason shows once something is selected.
        requestAnimationFrame(() => reasonBox.current?.focus());
      },
      clear: () => setSelected(new Set()),
    }),
  );

  const counts = data?.statuses;
  const option = (s: FindingStatus) => ({
    value: s,
    label: counts ? `${FINDING_STATUS_NAME[s]} ${counts[s]}` : FINDING_STATUS_NAME[s],
  });

  return (
    <>
      <PageHead
        title="Findings"
        sub="Every shared finding across your reviews. Mark what was fixed, dismiss what was wrong with a reason, and remember dismissals so the repository's next review stops reporting them."
      />
      <div className="card">
        <div className="toolbar">
          <div className="seg-scroll">
            <Seg
              label="Status"
              value={filters.status}
              onChange={(status) => set({ status })}
              options={[
                option("open"),
                option("fixed"),
                option("dismissed"),
                option("addressed"),
                option("merged"),
                { value: "all", label: "All" },
              ]}
            />
          </div>
          <FilterMenu
            dimensions={filterDimensions(filters, rows, repos)}
            onChange={(key, value) => set({ [key]: value } as Partial<Filters>)}
          />
        </div>

        {selected.size > 0 && (
          <fieldset className="toolbar bulk" disabled={decide.busy}>
            <span className="small">{selected.size} selected</span>
            <Button type="button" variant="outline" size="sm" onClick={() => apply("fixed")}>
              Mark fixed
            </Button>
            <label>
              Reason{" "}
              <select
                ref={reasonBox}
                className="input"
                value={reason}
                onChange={(e) => setReason(e.target.value as DismissReason)}
              >
                {DISMISS_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <input
              type="text"
              className="input"
              placeholder="Note (optional)"
              aria-label="Note"
              maxLength={4096}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />{" "}
              Remember
            </label>
            <Button type="button" variant="outline" size="sm" onClick={() => apply("dismissed")}>
              Dismiss
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => apply("open")}>
              Reopen
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelected(new Set())}
            >
              Clear
            </Button>
          </fieldset>
        )}
        {decide.error ? (
          <p className="error" role="alert">
            Could not update them: {why(decide.error)}.
          </p>
        ) : null}

        {error && !data ? (
          <LoadError what="findings" error={error} retry={reload} />
        ) : !data ? (
          <Loading what="findings" />
        ) : rows.length === 0 ? (
          <FindingsEmpty
            runner={props.runner}
            statuses={data.statuses}
            filters={filters}
            set={set}
          />
        ) : (
          <StackTable>
            <table className="findings-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={allOn}
                      onChange={() =>
                        setSelected(allOn ? new Set() : new Set(rows.map((r) => r.id)))
                      }
                    />
                  </th>
                  <th>Severity</th>
                  <th>Finding</th>
                  <th>Repository</th>
                  <th>Status</th>
                  <th>Found</th>
                </tr>
              </thead>
              <tbody ref={table}>
                {issues.map((issue, i) => {
                  const f = issue.latest;
                  const ids = idsOf(issue);
                  const on = ids.every((id) => selected.has(id));
                  const runs = shown.has(f.id);
                  return (
                    <tr
                      key={f.id}
                      data-row={i}
                      className={rowClass(on, cursor.shown && i === cursor.current)}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${f.title}`}
                          checked={on}
                          onChange={() => toggle(ids)}
                        />
                      </td>
                      <td>
                        <SeverityBadge severity={f.severity} />
                      </td>
                      <td className="finding-cell">
                        <div>
                          <Link to={findingPath(f.reviewId, f.id)}>{f.title}</Link>
                        </div>
                        <div className="subtle small">
                          <span className="mono">
                            {f.file}
                            {lines(f)}
                          </span>{" "}
                          · {notes(f)}
                        </div>
                        {issue.earlier.length > 0 && (
                          <Repeats
                            runs={issue.earlier.map((e) => ({
                              ...e,
                              place: `${e.file}${lines(e)}`,
                            }))}
                            open={runs}
                            toggle={() => showRuns(f.id)}
                          />
                        )}
                      </td>
                      <td className={f.name ? undefined : "mono"}>
                        {f.name ? <RepoPath repo={f.name} /> : f.repo}
                        {f.prNumber !== null && <span className="subtle"> #{f.prNumber}</span>}
                      </td>
                      <td>
                        <FindingStanding status={f.status} />
                        {f.reason && <div className="muted small">{reasonLabel(f.reason)}</div>}
                        {f.note && <div className="subtle small">{f.note}</div>}
                        <FindingReactions up={f.thumbsUp} down={f.thumbsDown} />
                      </td>
                      <td className="muted">{ago(f.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </StackTable>
        )}
        {next && (
          <Button
            type="button"
            variant="outline"
            disabled={loadMore.busy}
            onClick={() => loadMore.run()}
          >
            {loadMore.busy ? "Loading…" : "Load more"}
          </Button>
        )}
        {loadMore.error ? (
          <p className="error" role="alert">
            Could not load more: {why(loadMore.error)}.
          </p>
        ) : null}
      </div>
    </>
  );
}
