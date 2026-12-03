import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import type { PullActionOutcome } from "../../../src/shared/index.js";
import { why } from "../api.js";
import { useAction } from "../ui.js";
import { THREADS_ID } from "./jumps.js";
import { ThreadItem } from "./thread-item.js";
import { type Pull, type PullThreads, postThreads, useSuggestionPicks } from "./thread-steps.js";

// The pull request's review threads: their comments as Markdown, the
// suggestions in them, applied together as one commit of the head the
// threads were read at, and each thread resolved or reopened.

export function ThreadsPanel(props: {
  pull: Pull;
  threads: PullThreads;
  /** Fold the overview index when the conversation column already lists these threads beside the code. */
  folded?: boolean;
  onDone: (o: PullActionOutcome) => void;
}) {
  const { read, threads, resolve, reply, sendError } = props.threads;
  const { data, error, reload } = read;
  const picks = useSuggestionPicks(props.pull, threads);
  const commit = useAction(postThreads);
  // A commit of the page's batch may have applied suggestions here.
  const commits = picks.batch?.commits ?? 0;
  useEffect(() => {
    if (commits > 0) reload();
  }, [commits, reload]);

  if (error && !data) {
    return <p className="error small">Could not read the review threads: {why(error)}.</p>;
  }
  if (!data || threads.length === 0) return null;
  const { picked } = picks;
  const open = threads.filter((t) => !t.resolved).length;
  const resolved = threads.length - open;
  const offers = threads.some(
    (t) => !t.resolved && t.comments.some((c) => c.suggestions.some((s) => s.applicable)),
  );
  const failed = sendError ?? commit.error;
  const counts = [open > 0 ? `${open} open` : "", resolved > 0 ? `${resolved} resolved` : ""]
    .filter(Boolean)
    .join(" · ");
  const list = (
    <ul className="thread-index">
      {threads.map((t) => (
        <ThreadItem
          key={t.id}
          t={t}
          indexed
          picked={picked}
          blocked={picks.blocked(t)}
          toggle={picks.toggle}
          reply={(body) => reply(t.id, body)}
          resolve={() => void resolve(t.id, !t.resolved)}
        />
      ))}
    </ul>
  );
  return (
    <section id={THREADS_ID} className="stack pull-threads" aria-label="Review threads">
      {props.folded && !offers ? (
        <details className="pull-part">
          <summary className="pull-part-head">
            <span className="fold" aria-hidden="true" />
            <h2 className="card-title grow">Review threads</h2>
            <span className="subtle small">{counts}</span>
          </summary>
          <div className="thread-panel-body">{list}</div>
        </details>
      ) : (
        <>
          <div className="row-gap checks-head">
            <h2 className="card-title grow">Review threads</h2>
            <span className="subtle small">{counts}</span>
          </div>
          {list}
        </>
      )}
      {data.truncated && (
        <span className="subtle small">More threads are on the platform than one page reads.</span>
      )}
      {offers && !picks.batch && (
        <div className="row-gap thread-commit">
          <Button
            loading={commit.busy}
            disabled={picked.length === 0 || commit.busy}
            onClick={async () => {
              const r = await commit.run("apply-suggestions", {
                ...props.pull,
                head: data.head,
                suggestions: picked,
              });
              if (!r) return;
              props.onDone(r.outcome);
              if (r.outcome === "done") {
                picks.clear();
                reload();
              }
            }}
          >
            {picked.length === 1
              ? "Commit suggestion"
              : `Commit ${picked.length > 0 ? `${picked.length} ` : ""}suggestions`}
          </Button>
          <span className="subtle small">
            One commit on the pull request's branch, made as you.
            {props.pull.platform === "github" && " On GitHub, one file per commit."}
          </span>
        </div>
      )}
      {failed !== null && (
        <p className="error" role="alert">
          Could not send it: {why(failed)}.
        </p>
      )}
    </section>
  );
}
