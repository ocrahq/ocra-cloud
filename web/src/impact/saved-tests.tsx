import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  nextInspection,
  TEST_RESPONSES,
  type TestDecision,
  type TestPlanView,
} from "../../../src/shared/index.js";
import { ApiError, api } from "../api.js";
import { useRead } from "../cache.js";
import { FileTypeIcon } from "../pull/file-icon.js";
import { fileAtHead } from "../pull/file-menu.js";
import { Link } from "../router.js";
import { EvidenceTrace, FeedbackNote, inspectionText } from "./evidence-trace.js";
import { prioritySettings, QueueDecision } from "./priority.js";
import { short } from "./select.js";
import { label } from "./test-labels.js";

type Answer = { plan: TestPlanView | null };
type Choice = TestDecision["response"];
export function SavedTests({
  path,
  head,
  base,
  children,
  pullUrl,
  onFeedback,
  review,
  takeTarget,
}: {
  path: string;
  head: string;
  base?: string;
  children?: ReactNode;
  pullUrl?: string | null;
  onFeedback?: () => void;
  review?: { id: string; prNumber: number | null; prRepository: string | null };
  takeTarget?: () => number | undefined;
}) {
  const read = useRead<Answer>(path, { memoryOnly: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const pathId = useId();
  const [weak, setWeak] = useState(false);
  const saved = read.stale || read.error ? null : read.data?.plan;
  const plan =
    saved &&
    saved.head === head &&
    (!base || base === saved.evidence.baseSha) &&
    (!review ||
      (review.id === saved.reviewId &&
        review.prNumber === saved.number &&
        review.prRepository === saved.repository))
      ? saved
      : null;
  const inspect = useCallback((index: number, jump = false) => {
    const panel = list.current?.children[index]?.querySelector("details");
    if (!panel) return;
    panel.open = true;
    const summary = panel.querySelector("summary");
    if (jump) summary?.scrollIntoView({ block: "start" });
    summary?.focus({ preventScroll: jump });
  }, []);
  useEffect(() => {
    if (read.stale) return;
    const index = takeTarget?.();
    if (index !== undefined && plan?.evidence.suggestions[index]) inspect(index, true);
  }, [inspect, plan, read.stale, takeTarget]);
  if (!plan) return read.stale && !read.error ? null : children;
  const { evidence, decisions, reviewId, revision } = plan;
  const last = decisions.at(-1);
  const next = nextInspection(
    evidence.suggestions.map((item, index) => ({
      reviewed: decisions.some((d) => d.index === index),
      structural: Boolean(item.rule || item.via),
      summary: plan.feedbackHistory?.[index] ?? { count: 0 },
    })),
    weak,
  );
  const schedule = evidence.firstPass;
  const scheduled = schedule && evidence.suggestions[schedule.index];
  const source = scheduled?.via?.at(-1) ?? scheduled?.rule?.source;
  const post = async (index: number, response: Choice | "undo", trigger: HTMLButtonElement) => {
    if (busy) return;
    const focused = document.activeElement === trigger;
    setBusy(true);
    setError("");
    try {
      const updated = await api<Answer>(`/reviews/${encodeURIComponent(reviewId)}/tests`, {
        method: "POST",
        body: JSON.stringify({ index, response, revision, head, base: evidence.baseSha }),
      });
      // A feedback button disappears after a vote. Keep keyboard users on the
      // test they just rated unless they moved elsewhere while saving.
      if (
        focused &&
        (document.activeElement === trigger || document.activeElement === document.body)
      )
        inspect(index);
      read.change(() => updated);
      onFeedback?.();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        setError("This review changed. Check the latest feedback before trying again.");
        read.reload();
        onFeedback?.();
      } else setError("Could not save feedback. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card check-plan" aria-label="Test evidence">
      <div className="check-label">
        <h2>Tests to inspect</h2>
        <span className="small subtle">
          Base {short(evidence.baseSha)} · Head {short(head)}
        </span>
      </div>
      <p className="small muted">
        No tests run. Your feedback guides future reviews and leaves this queue unchanged.{" "}
        <a href="/demo?view=evidence" target="_blank" rel="noreferrer">
          How feedback works
        </a>
      </p>
      {schedule && source && scheduled ? (
        <QueueDecision
          schedule={schedule}
          source={source}
          test={scheduled.path}
          item={scheduled}
          inspect={() => inspect(schedule.index)}
        />
      ) : (
        <p className="small muted">
          No initial queue decision recorded. <Link to={prioritySettings}>Set up priority</Link>
        </p>
      )}
      {next ? (
        <div className="inspection-next">
          <div className="check-label">
            <span className="small muted">
              {decisions.length} of {evidence.suggestions.length} reviewed ·{" "}
              {inspectionText[next.mode][0]}
            </span>
            <label className="small">
              <input type="checkbox" checked={weak} onChange={(e) => setWeak(e.target.checked)} />{" "}
              Weak evidence first
            </label>
            <Button variant="outline" size="sm" onClick={() => inspect(next.index)} disabled={busy}>
              Inspect next
            </Button>
          </div>
          <p className="mono small">{evidence.suggestions[next.index]?.path}</p>
          <p className="small">{inspectionText[next.mode][1]}</p>
        </div>
      ) : (
        evidence.suggestions.length > 0 && <p>All suggestions reviewed. No tests were run.</p>
      )}
      <ol ref={list}>
        {evidence.suggestions.map((item, index) => {
          const { path: file, history, rule, via } = item;
          const decision = decisions.find((d) => d.index === index);
          const link = fileAtHead(pullUrl ?? null, head, file);
          const previous = plan.feedbackHistory?.[index] ?? {
            count: plan.priorRelevant[index] ?? 0,
          };
          return (
            <li key={file}>
              <details>
                <summary aria-describedby={`${pathId}-${index}`}>
                  <span className="fold" aria-hidden="true" />
                  <FileTypeIcon name={file} />
                  <span className="check-file mono">{file.split("/").at(-1)}</span>
                  {previous.count > 0 && (
                    <span className="small muted">
                      {previous.count} prior {previous.count === 1 ? "PR" : "PRs"}
                    </span>
                  )}
                  <span className="check-symbol">
                    {decision
                      ? label[decision.response]
                      : [via, history, rule].filter(Boolean).length > 1
                        ? [via && "Import", history && "History", rule && "Rule"]
                            .filter(Boolean)
                            .join(" · ")
                        : rule
                          ? `~${rule.lines} / ${rule.limit} lines`
                          : history
                            ? `${history.commits} co-change${history.commits === 1 ? "" : "s"}`
                            : "Import"}
                  </span>
                </summary>
                <div className="check-proof">
                  <span className="mono small" id={`${pathId}-${index}`}>
                    {link ? (
                      <a href={link} target="_blank" rel="noreferrer">
                        {file}
                      </a>
                    ) : (
                      file
                    )}
                  </span>
                  <EvidenceTrace item={item} depth={evidence.historyDepth} />
                  <FeedbackNote summary={previous} />
                  <p className="small muted">
                    {decision && decision.response !== "relevant"
                      ? "Later reviews will stop counting earlier confirmations for this pair."
                      : !via && !rule
                        ? "Co-edits alone cannot move a task, even when marked relevant."
                        : decision
                          ? "Later reviews can use this if the same evidence returns within 90 days."
                          : "Mark “Relevant” on two PRs to support this link. “Outdated” or “Not relevant” stops earlier confirmations."}
                  </p>
                  {!decision && (
                    <div className="check-actions">
                      {TEST_RESPONSES.map((choice) => (
                        <Button
                          key={choice}
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={(event) => void post(index, choice, event.currentTarget)}
                        >
                          {label[choice]}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      {last && (
        <div className="check-label">
          <span className="small muted" role="status">
            Saved · {evidence.suggestions[last.index]?.path} · {label[last.response]}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={(event) => void post(last.index, "undo", event.currentTarget)}
          >
            Undo
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="small">
          {error}
        </p>
      )}
    </section>
  );
}
