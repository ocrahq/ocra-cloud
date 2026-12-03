import type { LucideIcon } from "lucide-react";
import Radio from "lucide-react/icons/radio";
import Users from "lucide-react/icons/users";
import { Status } from "@/components/status";
import type { LiveRunView } from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { ago, count, sourceLabel, usd } from "../format.js";
import { SourceMark } from "../platform-mark.js";
import { pullNumber } from "../platform-names.js";
import { RepoPath } from "../repo-path.js";
import { Link } from "../router.js";
import { EmptyState, LoadError, Loading, PageHead } from "../ui.js";
import { VerdictStatus } from "../verdict-status.js";

// Reviews relayed while they run: the account's own, and the ones others
// shared with it.

type LiveList = { runs: LiveRunView[]; shared: LiveRunView[] };

const STATE = {
  running: { label: "Running", tone: "run" },
  finished: { label: "Finished", tone: "ok" },
  failed: { label: "Stopped", tone: "err" },
} as const;

/** Whether two runs, one after the other in the list, reviewed the same thing: the second is shown as an earlier run of the first. */
const sameTarget = (a: LiveRunView, b: LiveRunView) =>
  a.source === b.source &&
  a.repo === b.repo &&
  a.prNumber === b.prNumber &&
  a.target === b.target &&
  a.owner === b.owner;

export function Live() {
  const list = useRead<LiveList>("/live");
  return (
    <>
      <PageHead
        title="Live"
        sub="Reviews as they run. Share one to watch it and talk about its findings together."
      />
      {list.error && !list.data ? (
        <LoadError what="live reviews" error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading what="live reviews" />
      ) : (
        <>
          <Runs
            title="Your runs"
            runs={list.data.runs}
            empty={{
              icon: Radio,
              title: "No live runs yet",
              text: "A review appears here while it runs when your account shares findings (Settings). Run ocra review signed in, and its address is printed at the start.",
            }}
          />
          <Runs
            title="Shared with you"
            runs={list.data.shared}
            empty={{
              icon: Users,
              title: "Nothing shared with you",
              text: "Runs others share with you by name appear here.",
            }}
          />
        </>
      )}
    </>
  );
}

function Runs(props: {
  title: string;
  runs: LiveRunView[];
  empty: { icon: LucideIcon; title: string; text: string };
}) {
  return (
    <div className="card section">
      <div className="card-head">
        <h2>{props.title}</h2>
        {props.runs.length > 0 && (
          <span className="subtle small">{count(props.runs.length, "run")}</span>
        )}
      </div>
      {props.runs.length === 0 ? (
        <EmptyState icon={props.empty.icon} title={props.empty.title}>
          {props.empty.text}
        </EmptyState>
      ) : (
        <ul className="live-list">
          {props.runs.map((r, i) => {
            const state = STATE[r.state];
            const again = i > 0 && sameTarget(props.runs[i - 1] as LiveRunView, r);
            return (
              <li key={r.id} className={again ? "live-again" : undefined}>
                <Link className="list-row" to={`/live/${r.id}`}>
                  <SourceMark source={r.source} />
                  {again ? (
                    <span className="grow subtle small row-gap">
                      <span>Earlier run</span>
                      {r.runId && <span className="mono">{r.runId.slice(-6)}</span>}
                    </span>
                  ) : (
                    <span className="grow stack-tight">
                      <span className="strong">{r.title || r.target || "Review"}</span>
                      <span className="subtle small">
                        {r.repo ? <RepoPath repo={r.repo} /> : sourceLabel(r.source)}
                        {r.prNumber
                          ? ` ${pullNumber(r.source === "gitlab" ? "gitlab" : "github", r.prNumber)}`
                          : ""}
                        {r.access !== "owner" ? ` · from ${r.owner}` : ""}
                      </span>
                    </span>
                  )}
                  {r.state === "finished" ? (
                    <VerdictStatus verdict={r.verdict} complete brief />
                  ) : (
                    <Status tone={state.tone}>{state.label}</Status>
                  )}
                  <span className="num subtle small hide-narrow live-cost">{usd(r.costUsd)}</span>
                  <span className="subtle small live-age">{ago(r.updatedAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
