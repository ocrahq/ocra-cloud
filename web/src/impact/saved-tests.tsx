import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { TEST_RESPONSES, type TestDecision, type TestPlanView } from "../../../src/shared/index.js";
import { ApiError, api } from "../api.js";
import { useRead } from "../cache.js";
import { FileTypeIcon } from "../pull/file-icon.js";
import { fileAtHead } from "../pull/file-menu.js";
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
}: {
  path: string;
  head: string;
  base?: string;
  children?: ReactNode;
  pullUrl?: string | null;
}) {
  const read = useRead<Answer>(path, { memoryOnly: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan = read.data?.plan;
  if (read.error || (!read.stale && !plan)) return <>{children}</>;
  if (!plan || read.stale) return null;
  const { evidence, decisions, reviewId, revision } = plan;
  if (plan.head !== head || (base && base !== evidence.baseSha)) return <>{children}</>;
  const last = decisions.at(-1);
  const post = async (index: number, response: Choice | "undo") => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api<Answer>(`/reviews/${encodeURIComponent(reviewId)}/tests`, {
        method: "POST",
        body: JSON.stringify({ index, response, revision, head, base: evidence.baseSha }),
      });
      read.change(() => updated);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        setError("This review changed. Check the latest feedback before trying again.");
        read.reload();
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
        From the reviewed commits. No tests run. Feedback is saved to this review.
      </p>
      <ol>
        {evidence.suggestions.map(({ path: file, history, rule, via }, index) => {
          const decision = decisions.find((d) => d.index === index);
          const link = fileAtHead(pullUrl ?? null, head, file);
          const previous = plan.priorRelevant[index] ?? 0;
          return (
            <li key={file}>
              <details>
                <summary className="fold">
                  <FileTypeIcon name={file} />
                  <span className="check-file mono">{file.split("/").at(-1)}</span>
                  <span className="check-symbol">
                    {decision
                      ? label[decision.response]
                      : rule
                        ? `~${rule.lines} / ${rule.limit} lines`
                        : history
                          ? `${history.commits} co-change${history.commits === 1 ? "" : "s"}`
                          : "Import"}
                  </span>
                </summary>
                <div className="check-proof">
                  <span className="mono small">
                    {link ? (
                      <a href={link} target="_blank" rel="noreferrer">
                        {file}
                      </a>
                    ) : (
                      file
                    )}
                  </span>
                  {via && (
                    <p className="small">
                      Imports <span className="mono">{via.join(" → ")}</span>
                    </p>
                  )}
                  {history && (
                    <p className="small">
                      Changed with <span className="mono">{history.source}</span> in{" "}
                      {history.commits} of {evidence.historyDepth} commits. Last together{" "}
                      {history.lastSharedAgo === 0
                        ? "at the base"
                        : `${history.lastSharedAgo} commit${history.lastSharedAgo === 1 ? "" : "s"} before the base`}
                      .
                    </p>
                  )}
                  {rule && (
                    <p className="small">
                      <span className="mono">{rule.source}</span> may reach {rule.lines} lines
                      against a limit of {rule.limit}.
                    </p>
                  )}
                  {previous > 0 && (
                    <p className="small muted">
                      Marked relevant for the same file pair in {previous} earlier{" "}
                      {previous === 1 ? "PR" : "PRs"}.
                    </p>
                  )}
                  {!decision && (
                    <div className="check-actions">
                      {TEST_RESPONSES.map((choice) => (
                        <Button
                          key={choice}
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void post(index, choice)}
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
            onClick={() => void post(last.index, "undo")}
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
