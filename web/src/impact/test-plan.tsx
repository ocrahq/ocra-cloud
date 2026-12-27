import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { GraphRepoView, ImpactView } from "../../../src/shared/index.js";
import { TEST_RESPONSES } from "../../../src/shared/index.js";
import { FileTypeIcon } from "../pull/file-icon.js";
import { lineUrl, short, symbolsOf } from "./select.js";
import { label } from "./test-labels.js";
import { evidenceState, type Lead, suggested, testLeads } from "./test-leads.js";

type Props = {
  view: ImpactView;
  repo?: GraphRepoView;
  head: string;
  base?: string;
  finding?: { file: string; lineStart: number | null } | null;
};

export function TestPlan({ repo, view, head, base, finding }: Props) {
  const { pull, graph } = view;
  if (!graph || !pull) return null;
  const leads = testLeads(finding ? symbolsOf(view.symbols, finding) : view.symbols);
  if (!leads.length) return null;
  const state = evidenceState(view, head, base);
  if (state === "off") return null;
  if (state !== "ready")
    return (
      <p className="check-stale muted small">
        {state === "head"
          ? "Test suggestions hidden. The pull request has changed since this review."
          : state === "base"
            ? "Test suggestions hidden until the graph matches the pull request base."
            : "Test suggestions hidden. The list of changed files is incomplete."}
      </p>
    );
  const partial =
    graph.truncated ||
    view.more > 0 ||
    pull.unread > 0 ||
    view.symbols.some((s) => s.useCount > s.uses.length);
  return (
    <Picks
      key={JSON.stringify([repo?.id, pull.head, graph.commit, finding?.file, finding?.lineStart])}
      leads={leads}
      repo={repo}
      commit={graph.commit}
      partial={partial}
    />
  );
}

const responses = TEST_RESPONSES.map((r) => label[r]);
type Decision = { path: string; response: (typeof responses)[number] };
function Picks({
  leads,
  repo,
  commit,
  partial,
}: {
  leads: Lead[];
  repo: GraphRepoView | undefined;
  commit: string;
  partial: boolean;
}) {
  const [decisions, decide] = useState<Decision[]>([]);
  const hidden = decisions.map((d) => d.path);
  const last = decisions.at(-1);
  const picks = suggested(leads, hidden);
  return (
    <section className="card check-plan" aria-label="Tests to inspect">
      <div className="check-label">
        <h2>Tests to inspect</h2>
        <span className="small subtle">{repo ? `Base ${short(commit)}` : "Sample graph"}</span>
      </div>
      <p className="small muted">
        Matched by symbol name in unchanged files. No tests run.
        {partial ? " Some references were unavailable." : ""}
      </p>
      <ol>
        {picks.map(({ path, matches, additional }) => {
          const first = matches[0];
          if (!first) return null;
          const filename = path.split("/").at(-1);
          const target = `${path}:${first.use.line}`;
          return (
            <li key={path}>
              <details>
                <summary>
                  <span className="fold" aria-hidden="true" />
                  <FileTypeIcon name={path} />
                  <span className="check-file mono">{filename}</span>
                  <span className="check-symbol mono">
                    {first.symbol.name}
                    {matches.length > 1 ? ` +${matches.length - 1}` : ""}
                  </span>
                </summary>
                <div className="check-proof">
                  <p className="small">
                    {additional === 0
                      ? "Another reference to a change listed above."
                      : additional === 1
                        ? "First match for one changed file."
                        : `First match for ${additional} changed files.`}{" "}
                    {matches.some((m) => m.symbol.change === "signature") &&
                      "Signature changes get priority."}
                  </p>
                  <span className="mono small">
                    {repo ? (
                      <a
                        href={lineUrl(repo, commit, path, first.use.line)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {target}
                      </a>
                    ) : (
                      target
                    )}
                  </span>
                  {matches.slice(0, 4).map(({ symbol, use }) => (
                    <p
                      className="small muted"
                      key={JSON.stringify([symbol.path, symbol.name, symbol.startLine])}
                    >
                      Line {use.line} mentions <span className="mono">{symbol.name}</span>
                      {use.within ? (
                        <>
                          {" "}
                          in <span className="mono">{use.within}</span>
                        </>
                      ) : null}
                      .{" "}
                      {symbol.change === "signature"
                        ? "Signature changed in"
                        : symbol.change === "added"
                          ? "New definition in"
                          : "Body changed in"}{" "}
                      <span className="mono">{symbol.path}</span>.
                    </p>
                  ))}
                  {matches.length > 4 && (
                    <span className="small muted">{matches.length - 4} more symbol matches</span>
                  )}
                  <p className="small muted">Mark to see the next test. Only for this view.</p>
                  <div className="check-actions">
                    {responses.map((response) => (
                      <Button
                        key={response}
                        size="sm"
                        variant="outline"
                        onClick={() => decide([...decisions, { path, response }])}
                      >
                        {response}
                      </Button>
                    ))}
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      {last && (
        <div className="check-label">
          <span className="small muted" role="status">
            {last.path} · {last.response} · {hidden.length} reviewed in this view
          </span>
          <Button variant="outline" size="sm" onClick={() => decide(decisions.slice(0, -1))}>
            Undo
          </Button>
        </div>
      )}
    </section>
  );
}
