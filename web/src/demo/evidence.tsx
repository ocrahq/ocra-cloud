import ArrowLeft from "lucide-react/icons/arrow-left";
import ArrowRight from "lucide-react/icons/arrow-right";
import RotateCcw from "lucide-react/icons/rotate-ccw";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { summarizeTestFeedback } from "../../../src/shared/index.js";
import { FeedbackNote } from "../impact/evidence-trace.js";
import { FileTypeIcon } from "../pull/file-icon.js";
import { searchParam } from "../router.js";

// Recorded engine selections for the public PRs. Only the vote is simulated.
const checks = {
  node: ["node/index.test.ts", "Import", "Imports src/context.ts in both revisions."],
  factory: ["factory/index.test.ts", "Import", "Imports src/types.ts, which changed in both PRs."],
  common: [
    "common.case.test.ts",
    "Git history",
    "Changed with linear-router/router.ts in three earlier commits.",
  ],
  router: [
    "linear-router/router.test.ts",
    "Git history",
    "Co-edited with seven changed files in a single earlier commit.",
  ],
  commands: [
    "commands-workflow.test.ts",
    "Import",
    "Imports workflow.ts directly. The same link appears in both revisions.",
  ],
  history: [
    "deliver.test.ts",
    "Git history",
    "Changed alongside workflow.ts once in the earlier history window.",
  ],
  rule: [
    "changelog.test.mjs",
    "Project rule",
    "Checks pending release notes. Both pull requests include a changeset.",
  ],
  workflow: [
    "workflow.test.ts",
    "Import",
    "Imports workflow.ts and checks the generated workflow against the manual.",
  ],
} as const;
const order = {
  5541: ["node", "common", "factory"],
  5674: ["node", "router", "factory"],
  855: ["commands", "history", "rule"],
  900: ["commands", "rule", "workflow"],
} as const;

export function EvidenceDemo() {
  const hono = searchParam("repo") === "hono";
  const earlier = hono ? 5541 : 855,
    later = hono ? 5674 : 900;
  const repo = hono ? "honojs/hono" : "ocrahq/Open-CR-Agent";
  const project = `https://github.com/${repo}/pull/`;
  const [pr, setPr] = useState<keyof typeof order>(later);
  const oldTest = hono ? checks.common[0] : checks.history[0];
  const newTest = hono ? checks.router[0] : checks.workflow[0];
  const [outdated, setOutdated] = useState(false);
  const history = summarizeTestFeedback([
    { number: earlier, head: "sample", at: 1, response: outdated ? "outdated" : "relevant" },
  ]);
  return (
    <section className="evidence-demo">
      <a className="small muted" href="/demo">
        <ArrowLeft size={14} aria-hidden="true" /> Live review demo
      </a>
      <header>
        <div className="demo-head-row">
          <p className="small muted">Recorded by ocra · Public pull requests</p>
          <nav aria-label="Example repository" className="check-actions">
            <a href="/demo?view=evidence" aria-current={hono ? undefined : "page"}>
              Open-CR-Agent
            </a>
            <a href="/demo?view=evidence&amp;repo=hono" aria-current={hono ? "page" : undefined}>
              Hono
            </a>
          </nav>
        </div>
        <h1>Why did the test plan change?</h1>
        <p>
          Two changes to <span className="mono">{hono ? "src/context.ts" : "workflow.ts"}</span>.
          Three spots for unchanged tests. Compare what ocra picked each time.
        </p>
      </header>
      <div className="evidence-layout">
        <section className="card check-plan" aria-label="Recorded test plans">
          <div className="check-label">
            <fieldset className="check-actions" aria-label="Compare pull requests">
              {([earlier, later] as const).map((n) => (
                <Button
                  key={n}
                  size="sm"
                  aria-pressed={pr === n}
                  variant={pr === n ? "default" : "outline"}
                  onClick={() => setPr(n)}
                >
                  PR #{n}
                </Button>
              ))}
            </fieldset>
            <a href={project + pr} target="_blank" rel="noreferrer" className="small">
              View on GitHub <ArrowRight aria-hidden="true" size={14} />
            </a>
          </div>
          <div aria-live="polite">
            <ol>
              {order[pr].map((key) => {
                const [name, signal, explanation] = checks[key];
                return (
                  <li key={key} className="evidence-pick">
                    <div className="check-label">
                      <FileTypeIcon name={name} />
                      <span className="check-file mono">{name}</span>
                      <span className="check-symbol small">{signal}</span>
                    </div>
                    <p className="small muted">{explanation}</p>
                  </li>
                );
              })}
            </ol>
            <p className="evidence-delta">
              {pr === earlier ? (
                <>
                  Past co-edits helped <span className="mono">{oldTest}</span> earn a spot. Switch
                  to #{later} to see if it stayed.
                </>
              ) : (
                <>
                  Two tests stayed. <span className="mono">{newTest}</span> took the spot previously
                  held by <span className="mono">{oldTest}</span>. An earlier co-edit alone does not
                  reserve a spot.
                </>
              )}
            </p>
          </div>
        </section>
        <section className="card check-plan" aria-label="Simulated feedback">
          <p className="small muted">Try it · Simulated feedback</p>
          <h2>What if feedback changes?</h2>
          <p>
            Suppose you marked{" "}
            <span className="mono">{hono ? checks.node[0] : checks.commands[0]}</span> relevant in #
            {earlier}. Change that vote and see what #{later} would show.
          </p>
          <div className="evidence-vote" role="status">
            <span className="small muted">#{later} · Earlier confirmations</span>
            <strong>{history.count}</strong>
            <FeedbackNote summary={history} />
          </div>
          <Button onClick={() => setOutdated((v) => !v)} variant={outdated ? "outline" : "default"}>
            {outdated ? (
              <>
                <RotateCcw size={14} aria-hidden="true" /> Undo
              </>
            ) : (
              `Mark #${earlier} outdated`
            )}
          </Button>
          <p className="small muted">Sample only. Nothing is saved or sent to GitHub.</p>
        </section>
      </div>
      <details className="evidence-more">
        <summary>
          <span className="fold" aria-hidden="true" />
          How to see evidence on your own reviews
        </summary>
        <p>
          Enable findings sharing for your account and CLI. Set{" "}
          <code>OCRA_SHARE_TEST_EVIDENCE=1</code> when reviewing a pull request with both commits
          available locally. Suggested test paths and their supporting references will be shared
          with Cloud.
        </p>
        <p>
          For a local preview, run <code>ocra review --plan --test-evidence</code>. This shows test
          suggestions without running the tests.
        </p>
      </details>
    </section>
  );
}
