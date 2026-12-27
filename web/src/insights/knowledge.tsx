import { useState } from "react";
import type { KnowledgeEntry, KnowledgeView } from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { FeedbackNote } from "../impact/evidence-trace.js";
import { label } from "../impact/test-labels.js";
import { Link } from "../router.js";
import { LoadError, Loading } from "../ui.js";

const preview = {
  blocked: "Stopped by feedback or changed evidence.",
  insufficient: "Needs confirmation in at least two earlier PRs.",
  history: "Co-edits alone cannot establish a link.",
  eligible: "Repeated support and a current import or rule qualify this for a focus check.",
} satisfies Record<KnowledgeEntry["preview"], string>;
const states = { confirmed: "Confirmed", reused: "Reused", stopped: "Stopped", unrated: "Unrated" };
type State = KnowledgeEntry["state"];

// Entries arrive newest first. Keep all states visible along the path,
// even when the list is filtered down to one particular outcome.
function Evolution({
  entry,
  entries,
  sample,
}: {
  entry: KnowledgeEntry;
  entries: KnowledgeEntry[];
  sample: boolean;
}) {
  const related = entries
    .filter(
      (row) =>
        row.test === entry.test && row.sources.some((source) => entry.sources.includes(source)),
    )
    .reverse();
  return (
    <section aria-label="Evidence timeline" className="evolution">
      <p className="small muted">Evidence timeline · Oldest first in this selection</p>
      <ol>
        {related.map((row, index) => {
          const previous = related[index - 1];
          const renewed =
            row.state === "confirmed" &&
            (previous?.state === "stopped" || row.history.stopped || row.history.reset);
          const reason = row.response
            ? label[row.response]
            : row.history.count
              ? `Confirmed in #${row.history.latest}`
              : row.history.reset?.reason === "expired"
                ? "Past 90 days"
                : row.history.reset
                  ? "Evidence changed"
                  : row.history.stopped
                    ? label[row.history.stopped.response]
                    : "No feedback";
          return (
            <li key={row.reviewId} aria-current={row === entry ? "step" : undefined}>
              <span>
                {sample || row === entry ? (
                  `#${row.number}`
                ) : (
                  <Link to={`/reviews/${encodeURIComponent(row.reviewId)}`}>#{row.number}</Link>
                )}
              </span>
              <span>{renewed ? "Confirmed again" : states[row.state]}</span>
              <span className="muted">
                {reason}
                {row.at && (
                  <>
                    {" "}
                    · <time dateTime={row.at}>{row.at.slice(0, 10)}</time>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function KnowledgeList({
  entries,
  sample = false,
}: {
  entries: KnowledgeEntry[];
  sample?: boolean;
}) {
  const [filter, setFilter] = useState<State | null>(null);
  const visible = entries.filter((e) => !filter || filter === e.state);
  return (
    <>
      <fieldset className="knowledge-counts" aria-label="Filter test suggestions">
        {(Object.keys(states) as State[]).map((state) => (
          <button
            type="button"
            key={state}
            aria-pressed={filter === state}
            onClick={() => setFilter(filter === state ? null : state)}
          >
            <span className="small">{states[state]}</span>
            <strong>{entries.filter((e) => e.state === state).length}</strong>
          </button>
        ))}
      </fieldset>
      <p className="small muted">
        Each suggestion counts once. Reused means the same evidence returned with prior support.
        Stopped includes expired, changed or rejected evidence.
      </p>
      <div className="knowledge-items">
        {visible.map((e) => (
          <details
            open={sample && e === visible[0] ? true : undefined}
            key={JSON.stringify([e.reviewId, e.test])}
          >
            <summary>
              <span className="fold" aria-hidden="true" />
              <span className="small muted">#{e.number}</span>
              <span className="mono small check-file">{e.test}</span>
              <span className="small">{states[e.state]}</span>
            </summary>
            <div className="check-proof">
              <p className="mono small">
                {e.sources.join(", ")} → {e.test}
              </p>
              {e.response && (
                <p className="small">
                  Feedback on #{e.number} · {label[e.response]}
                </p>
              )}
              {e.state === "unrated" && (
                <p className="small muted">No feedback to reuse for this suggestion.</p>
              )}
              <Evolution entry={e} entries={entries} sample={sample} />
              <FeedbackNote summary={e.history} />
              <p className="small muted">Ask ocra · {preview[e.preview]}</p>
              {!sample && (
                <Link to={`/reviews/${encodeURIComponent(e.reviewId)}`}>
                  Open review #{e.number}
                </Link>
              )}
            </div>
          </details>
        ))}
        {!visible.length && (
          <p className="small muted">
            No matches. Select the active filter again to show all suggestions.
          </p>
        )}
      </div>
    </>
  );
}

export function KnowledgeSection({ days }: { days: number }) {
  const [repo, setRepo] = useState("");
  const path = `/insights/knowledge?days=${days}${repo ? `&repo=${encodeURIComponent(repo)}` : ""}`;
  const { data, stale, error, reload } = useRead<KnowledgeView>(path, { memoryOnly: true });
  if (error) return <LoadError what="repository knowledge" error={error} retry={reload} />;
  if (stale || !data) return <Loading what="repository knowledge" />;
  const repos = data.repositories ?? [];
  return (
    <section className="section card knowledge" aria-label="Repository knowledge">
      <div className="check-label">
        <h2>Repository knowledge</h2>
        {repos.length > 0 && (
          <select
            className="input"
            aria-label="Knowledge repository"
            value={data.repository ?? ""}
            onChange={(e) => setRepo(e.target.value)}
          >
            {!data.repository && <option value="">Choose a repository</option>}
            {repos.map((name) => (
              <option key={name} value={name}>
                {name.replace(/^https?:\/\//, "")}
              </option>
            ))}
          </select>
        )}
      </div>
      {data.repository ? (
        <>
          <p className="small muted">
            {data.more ? "Newest " : ""}
            {data.plans} shared test {data.plans === 1 ? "plan" : "plans"} · Last {days} days.
            History looks back up to 90 days from each review.
          </p>
          <KnowledgeList key={path} entries={data.entries} />
        </>
      ) : (
        <p className="small muted">
          No shared test plans for this selection.{" "}
          <a href="/demo?view=evidence">Explore the example and sharing instructions</a>
        </p>
      )}
    </section>
  );
}
