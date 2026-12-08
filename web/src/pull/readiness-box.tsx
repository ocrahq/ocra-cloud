import Clock from "lucide-react/icons/clock";
import { Fragment, type ReactNode } from "react";
import { Status } from "@/components/status";
import type {
  CodeOwnerGroupView,
  PullReadinessView,
  ReadinessItem,
  ReadinessKind,
  ReadinessState,
} from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { count } from "../format.js";
import { CloseGlyph, DoneGlyph } from "../glyphs.js";
import { Loading } from "../ui.js";
import { NarrowFold } from "./narrow-fold.js";
import { useReloadOn } from "./reads.js";

// What still stands between this pull request and its merge, one line per
// requirement, read live as the user. A requirement the user's token cannot
// read is shown quietly: it is not a failure.

const LABEL: Record<ReadinessKind, string> = {
  draft: "Draft",
  conflicts: "Conflicts",
  approvals: "Approvals",
  code_owners: "Code owners",
  required_checks: "Required checks",
  threads: "Threads",
  premerge_checks: "Pre-merge checks",
  critical_findings: "Critical findings",
};

const MARK: Record<ReadinessState, { label: string; cls: string }> = {
  met: { label: "Met", cls: "ok" },
  unmet: { label: "Not met", cls: "err" },
  pending: { label: "Waiting", cls: "wait" },
  unknown: { label: "Cannot be read", cls: "muted" },
};

function Mark(props: { state: ReadinessState }) {
  const mark = MARK[props.state];
  return (
    <span className={`check-mark ${mark.cls}`} role="img" aria-label={mark.label}>
      {props.state === "met" && <DoneGlyph size={14} />}
      {props.state === "unmet" && <CloseGlyph size={14} />}
      {props.state === "pending" && <Clock size={14} aria-hidden="true" />}
    </span>
  );
}

const RULE: Record<string, string> = {
  merge_queue: "a merge queue",
  required_deployments: "deployments",
  required_signatures: "signed commits",
  required_linear_history: "a linear history",
  code_scanning: "code scanning",
  workflows: "workflows",
  update: "permission to update the branch",
};
const ruleName = (type: string) => RULE[type] ?? type.replaceAll("_", " ");

function ownerLine(group: CodeOwnerGroupView): string {
  const files = group.files === null ? "" : `, ${count(group.files, "file")}`;
  if (group.approvedBy.length > 0) return `approved by ${group.approvedBy.join(", ")}${files}`;
  const need = group.required === false ? "optional" : "not approved yet";
  return `${group.state === "unknown" ? "cannot be read" : need}${files}`;
}

function Owners(props: { groups: CodeOwnerGroupView[] }) {
  return (
    <ul className="readiness-owners">
      {props.groups.map((g) => (
        <li key={g.owners.join(" ")}>
          <Mark state={g.state} />
          <span className="small">
            <span className="mono">{g.owners.join(" ")}</span>{" "}
            <span className="subtle">{ownerLine(g)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

type Pull = { platform: string; repo: string; number: number };

/** What stands between the pull request and its merge, read again when its head moves. */
export function useReadinessRead(
  pull: Pull,
  head: string | undefined,
  /** Counts up to read again at the same head. */
  rev = 0,
): { data: PullReadinessView | undefined; loading: boolean } {
  const q = new URLSearchParams({ ...pull, number: String(pull.number) }).toString();
  const read = useRead<PullReadinessView>(`/pulls/readiness?${q}`);
  useReloadOn(head, read.reload, q);
  useReloadOn(rev, read.reload, q);
  return { data: read.data, loading: read.loading };
}

export function useReadiness(
  pull: Pull,
  head: string | undefined,
  /** Counts up to read again at the same head. */
  rev = 0,
): PullReadinessView | undefined {
  return useReadinessRead(pull, head, rev).data;
}

/** Placeholder matching ReadinessBox while readiness loads on an open pull request. */
function ReadinessLoading() {
  return (
    <section className="card card-pad stack" aria-label="Merge readiness">
      <div className="row-gap checks-head">
        <h2 className="card-title grow">Merge readiness</h2>
      </div>
      <Loading what="merge readiness" inCard rows={4} />
    </section>
  );
}

/** What is in the way first: it is what the user came to find. */
const ORDER: ReadinessState[] = ["unmet", "pending", "unknown", "met"];

/**
 * One requirement on one line: its mark, its name, and on the right what decides it.
 * Why it is not met, and the source behind it, open in place under it.
 */
export function RequirementRow(props: {
  item: ReadinessItem;
  /** Shown in the requirement's name's place: a source that is no requirement yet. */
  label?: string | undefined;
  /** What decides it, at the row's end: "CI 3/3", ocra's standing. */
  tag?: ReactNode;
  /** Starts open: what is under it is the thing to do next. */
  open?: boolean | undefined;
  children?: ReactNode;
}) {
  const { item: i } = props;
  const why = i.state !== "met" && i.detail ? i.detail : null;
  const line = (
    <>
      <Mark state={i.state} />
      <span className="req-label">{props.label ?? LABEL[i.kind]}</span>
      {props.tag && <span className="req-tag subtle small">{props.tag}</span>}
    </>
  );
  const cls = `req${i.state === "unknown" ? " readiness-unread" : ""}`;
  if (!props.children && !why) {
    return (
      <li className={cls} title={i.detail || undefined}>
        <div className="req-row">
          {line}
          <span className="fold-room" aria-hidden="true" />
        </div>
      </li>
    );
  }
  return (
    <li className={cls}>
      <details className="req-fold" open={props.open}>
        <summary className="req-row" title={why ? undefined : i.detail || undefined}>
          {line}
          <span className="fold" aria-hidden="true" />
        </summary>
        <div className="req-body">
          {why && <span className="subtle small">{why}</span>}
          {props.children}
        </div>
      </details>
    </li>
  );
}

function Item(props: { item: ReadinessItem; view: PullReadinessView }) {
  const { item: i, view } = props;
  const owners = i.kind === "code_owners" && view.codeOwners.length > 0;
  const stale = i.kind === "approvals" && view.staleApprovals.length > 0;
  return (
    <RequirementRow item={i}>
      {owners || stale ? (
        <>
          {owners && <Owners groups={view.codeOwners} />}
          {stale && (
            <div className="subtle small">
              Approved an earlier head: {view.staleApprovals.join(", ")}
            </div>
          )}
        </>
      ) : undefined}
    </RequirementRow>
  );
}

/** A requirement's source, drawn as its row: CI for required checks, ocra for critical findings. */
export type Sources = Partial<Record<ReadinessKind, (item: ReadinessItem) => ReactNode>>;

export function ReadinessBox(props: {
  view: PullReadinessView | undefined;
  /** Shows a placeholder card matching ReadinessBox while readiness is loading. */
  loading?: boolean;
  sources?: Sources;
  /** Rows after the requirements: a source that decides none yet. */
  extra?: ReactNode;
  /** The merge, right under the list it follows from. */
  action?: ReactNode;
  /** Fold the requirement rows while a docked panel narrows the page, keeping the diff in reach. */
  compact?: boolean;
  /** A requirement whose row holds the next thing to do: it stays with the open rows, out of the phone's fold. */
  lead?: ReadinessKind | undefined;
  /** What the user can do about it here: updating a branch that fell behind. */
  children?: ReactNode;
}) {
  if (props.loading && !props.view) return <ReadinessLoading />;
  const data = props.view;
  if (!data?.ready) return null;
  const items = ORDER.flatMap((state) => data.items.filter((i) => i.state === state));
  const met = items.filter((i) => i.state === "met").length;
  const row = (i: ReadinessItem) => {
    const source = props.sources?.[i.kind];
    return source ? (
      <Fragment key={i.kind}>{source(i)}</Fragment>
    ) : (
      <Item key={i.kind} item={i} view={data} />
    );
  };
  const waits = (i: ReadinessItem) => i.state !== "met" || i.kind === props.lead;
  const open = items.filter(waits);
  const passed = items.filter((i) => !waits(i));
  const rows = (
    <div className="req-lists">
      {open.length > 0 && <ul className="req-list">{open.map(row)}</ul>}
      {passed.length > 0 &&
        (open.length > 0 ? (
          <NarrowFold label={`${passed.length} passed`}>
            <ul className="req-list">{passed.map(row)}</ul>
          </NarrowFold>
        ) : (
          <ul className="req-list">{passed.map(row)}</ul>
        ))}
      {props.extra && <ul className="req-list">{props.extra}</ul>}
    </div>
  );
  // A lead row is the next thing to do: it is not put away with requirements that are all met.
  const folded = (data.ready === "met" && !props.lead) || props.compact === true;
  const body = folded ? (
    <details key="rows" className="readiness-met">
      <summary className="subtle small">
        <span className="fold" aria-hidden="true" />
        {data.ready === "met"
          ? `All ${met} requirements met`
          : `${met} of ${data.items.length} requirements met`}
      </summary>
      {rows}
    </details>
  ) : (
    <Fragment key="rows">{rows}</Fragment>
  );
  const action = props.action ? <Fragment key="action">{props.action}</Fragment> : null;
  // Keyed array keeps MergeCard mounted when action moves above the rows on ready === "met".
  const sections = data.ready === "met" ? [action, body] : [body, action];
  return (
    <section className="card card-pad stack" aria-label="Merge readiness">
      <div className="row-gap checks-head">
        <h2 className="card-title grow">Merge readiness</h2>
        {data.ready === "unknown" ? (
          <Status tone="quiet">Nothing in the way</Status>
        ) : (
          <span className="subtle small">
            {met} of {data.items.length} met
          </span>
        )}
      </div>
      {sections}
      {props.children}
      {data.otherRules.length > 0 && (
        <span className="subtle small">
          Also required by branch rules: {data.otherRules.map(ruleName).join(", ")}
        </span>
      )}
    </section>
  );
}
