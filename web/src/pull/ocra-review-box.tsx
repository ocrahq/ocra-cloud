import ChevronRight from "lucide-react/icons/chevron-right";
import type { ReactNode } from "react";
import { Status } from "@/components/status";
import type {
  PullDescriptionDraftView,
  ReadinessItem,
  ReadinessKind,
} from "../../../src/shared/index.js";
import { ago, count } from "../format.js";
import { Link } from "../router.js";
import { RequirementRow } from "./readiness-box.js";
import { SourceFrame } from "./source-frame.js";

// Where ocra's review of this pull request stands, and the way into it: the
// review of the head on the page when there is one, else the newest.

/** Its row on a repository whose readiness does not read its findings: it decides nothing. */
export const UNGATED: ReadinessItem = { kind: "critical_findings", state: "unknown", detail: "" };

/**
 * The requirement whose row asks for ocra's first review of a pull request this
 * server can review: the next thing to do there, so the row starts open and in view.
 */
export const firstReview = (
  review: PullDescriptionDraftView["review"] | undefined,
  runs: boolean | undefined,
): ReadinessKind | undefined => (runs && review === null ? "critical_findings" : undefined);

export function OcraReviewBox(props: {
  /** The stored review, as the description's draft names it; undefined until read. */
  review: PullDescriptionDraftView["review"] | undefined;
  /** Its open findings drawn on the diff below. */
  open?: number;
  /** What the server's own runner adds: its queue's state and "Review now". */
  children?: ReactNode;
  /** Open findings of earlier heads, folded. */
  earlier?: ReactNode;
  /** The requirement of merge readiness its findings decide, drawn as that row. */
  row?: ReadinessItem | undefined;
  /** The row's name when it decides no requirement. */
  label?: string | undefined;
}) {
  const { review } = props;
  if (review === undefined)
    return props.row ? <RequirementRow item={props.row} label={props.label} /> : null;
  const unfinished = review?.current === true && !review.complete;
  const standing = !review?.current
    ? { text: "Out of date", tone: "quiet" as const }
    : unfinished
      ? { text: "Incomplete", tone: "warn" as const }
      : { text: "Reviewed", tone: "ok" as const };
  return (
    <SourceFrame
      row={props.row}
      label={props.label}
      name="ocra review"
      title={
        review ? (
          <Link to={`/reviews/${review.id}`} className="title-link">
            ocra review
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
        ) : undefined
      }
      status={review && <Status tone={standing.tone}>{standing.text}</Status>}
      short={review ? `ocra · ${standing.text}` : "ocra · Not reviewed"}
      open={review === null && props.children !== undefined}
    >
      {review && unfinished && (
        <span className="subtle small">
          The review of this head {ago(review.createdAt)} left files unreviewed, so it is not a
          pass.
        </span>
      )}
      {review && !unfinished && !props.children && (
        <span className="subtle small">
          {review.current
            ? `Reviewed this head ${ago(review.createdAt)}.`
            : `Last reviewed ${review.head.slice(0, 7)}, before the newest commits.`}
        </span>
      )}
      {!review && !props.children && (
        <span className="subtle small">
          Not reviewed yet. A review shows here once <span className="mono">ocra review</span> runs
          on this pull request, in CI or from the CLI.
        </span>
      )}
      {props.children}
      {review?.current && props.open !== undefined && props.open > 0 && (
        <span className="small">{count(props.open, "open finding")} on the diff below.</span>
      )}
      {props.earlier}
      {review && props.row && (
        <Link to={`/reviews/${review.id}`} className="small">
          Open the review
        </Link>
      )}
    </SourceFrame>
  );
}
