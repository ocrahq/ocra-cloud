import { Status, type StatusTone } from "@/components/status";
import type {
  MergeCheckResultView,
  MergeChecksConclusion,
  PullChecksView,
  ReadinessItem,
} from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { ago } from "../format.js";
import { CloseGlyph, DoneGlyph } from "../glyphs.js";
import { KIND_LABEL } from "../merge-checks/describe.js";
import { RequirementRow } from "./readiness-box.js";
import { useReloadOn } from "./reads.js";
import { SourceFrame } from "./source-frame.js";

// The repository's pre-merge checks on this head, evaluated live: what
// passed, what blocks the merge, what only warns.

const CONCLUSION: Record<MergeChecksConclusion, { text: string; tone: StatusTone }> = {
  success: { text: "All checks pass", tone: "ok" },
  neutral: { text: "Warnings", tone: "warn" },
  failure: { text: "Blocked", tone: "err" },
  pending: { text: "Waiting for the review", tone: "quiet" },
};

type Pull = { platform: string; repo: string; number: number };

function Mark(props: { r: MergeCheckResultView }) {
  if (props.r.outcome === "passed")
    return (
      <span className="check-mark ok" role="img" aria-label="Passed">
        <DoneGlyph size={14} />
      </span>
    );
  if (props.r.outcome === "failed")
    return (
      <span
        className={`check-mark ${props.r.mode === "block" ? "err" : "warn"}`}
        role="img"
        aria-label={props.r.mode === "block" ? "Failed, blocks" : "Failed, warns"}
      >
        <CloseGlyph size={14} />
      </span>
    );
  return <span className="check-mark muted" role="img" aria-label="Not evaluated" />;
}

export function ChecksBox(props: { pull: Pull; head: string; row?: ReadinessItem | undefined }) {
  const q = new URLSearchParams({ ...props.pull, number: String(props.pull.number) }).toString();
  const { data, reload } = useRead<PullChecksView>(`/pulls/checks?${q}`);
  useReloadOn(props.head, reload, q);
  const report = data?.report;
  if (!report) return props.row ? <RequirementRow item={props.row} /> : null;
  const c = CONCLUSION[report.conclusion];
  const n = (pick: (r: MergeCheckResultView) => boolean) => report.results.filter(pick).length;
  const passed = n((r) => r.outcome === "passed");
  return (
    <SourceFrame
      row={props.row}
      name="Pre-merge checks"
      status={<Status tone={c.tone}>{c.text}</Status>}
      short={`${passed}/${report.results.length}`}
    >
      <ul className="check-results">
        {report.results.map((r) => (
          <li key={r.id}>
            <Mark r={r} />
            <div>
              <div>
                {KIND_LABEL[r.kind]}
                {r.mode === "warn" && <span className="subtle"> · warns</span>}
              </div>
              <div className="subtle small">{r.detail}</div>
            </div>
          </li>
        ))}
      </ul>
      {data?.postedAt && (
        <span className="subtle small">Posted on the platform {ago(data.postedAt)}.</span>
      )}
    </SourceFrame>
  );
}
