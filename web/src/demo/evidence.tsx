import ArrowLeft from "lucide-react/icons/arrow-left";
import ArrowRight from "lucide-react/icons/arrow-right";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  agentContext,
  assessHistory,
  knowledgeState,
  nextInspection,
} from "../../../src/shared/index.js";
import { CopyButton } from "../copy-button.js";
import { FeedbackNote, inspectionText } from "../impact/evidence-trace.js";
import { PrioritySetup } from "../impact/priority.js";
import { KnowledgeList } from "../insights/knowledge.js";
import { FileTypeIcon } from "../pull/file-icon.js";
import { searchParam } from "../router.js";
import { InitialQueue, useDemoQueue } from "./initial-queue.js";

// Recorded engine selections for the public PRs. Votes and the next queue are simulated.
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
  const source = hono ? "src/context.ts" : "workflow.ts";
  const test = checks[order[later][0]][0];
  const queue = useDemoQueue(hono);
  const { second, scenario, setSecond, setScenario } = queue;
  const history = assessHistory([
    {
      number: earlier,
      head: "sample",
      created: 0,
      changed: scenario === "changed",
      ageDays: scenario === "expired" ? 91 : 1,
      decision: { at: 1, response: scenario === "outdated" ? "outdated" : "relevant" },
    },
  ]);
  const next = nextInspection(
    order[later].map((key, index) => ({
      reviewed: index === 0 && second,
      structural: checks[key][1] !== "Git history",
      summary: index === 0 ? history : { count: 0 },
    })),
    true,
  );
  const pick = next && order[later][next.index];
  if (!next || !pick) return null;
  const [action, reason] = inspectionText[next.mode];
  return (
    <section className="evidence-demo">
      <a className="small muted" href="/demo">
        <ArrowLeft size={14} aria-hidden="true" /> Live review demo
      </a>
      <header>
        <div className="demo-head-row">
          <p className="small muted">Review decisions · Public pull requests</p>
          <nav aria-label="Example repository" className="check-actions">
            <a href="/demo?view=evidence" aria-current={hono ? undefined : "page"}>
              Open-CR-Agent
            </a>
            <a href="/demo?view=evidence&amp;repo=hono" aria-current={hono ? "page" : undefined}>
              Hono
            </a>
          </nav>
        </div>
        <h1>What does ocra review first?</h1>
        <p>
          Confirm a link across two PRs, then change the evidence. Watch which task takes the first
          spot.
        </p>
      </header>
      <InitialQueue
        earlier={earlier}
        later={later}
        source={source}
        test={test}
        scenario={scenario}
        second={second}
        mode={queue.mode}
        onMode={queue.setMode}
        onVote={() => setSecond(!second)}
        onScenario={setScenario}
        others={
          hono ? ["src/types.ts", "src/router/linear-router/router.ts"] : ["review.ts", "config.ts"]
        }
      />
      <div className="check-label">
        <p className="small muted">
          Simulated votes stay in this demo. Parallel tasks may finish in any order.
        </p>
        <div className="check-actions">
          <CopyButton
            key={queue.link}
            text={queue.link}
            label="Copy scenario link"
            said="Scenario link copied"
            size="sm"
            variant="outline"
          />
          <Button size="sm" variant="ghost" onClick={queue.reset}>
            Reset scenario
          </Button>
        </div>
      </div>
      <h2 className="plan-origin">Where the evidence came from</h2>
      <div className="evidence-layout">
        <section className="card check-plan" aria-label="Recorded test plans">
          <p className="small muted">Recorded by ocra · Three test suggestions per PR</p>
          {hono && (
            <p className="small">
              #{later} reverts #{earlier}. Both touch the same file. A confirmation means this test
              is worth checking in either direction.
            </p>
          )}
          <div className="check-label plan-comparison">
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
          <p className="small muted">Try it · Simulated scenarios</p>
          <h2>What should I check in #{later}?</h2>
          <p>
            With “Weak evidence first” on, ocra suggests a test for you to inspect. This manual
            choice leaves the initial task queue unchanged.
          </p>
          <div className="evidence-vote" role="status">
            <strong>{action}</strong>
            <p className="mono small">Inspect next · {checks[pick][0]}</p>
            <p>{reason}</p>
            <FeedbackNote summary={history} subject={checks[order[later][0]][0]} />
          </div>
          {hono && (
            <p className="small muted">
              This replay includes a local multi-file co-edit omitted from shared plans.
            </p>
          )}
        </section>
      </div>
      <section className="section card knowledge" aria-label="Repository knowledge">
        <h2>Repository knowledge</h2>
        <p className="small muted">
          Simulated feedback · One test across two PRs. Change the scenario above to see when reuse
          stops.
        </p>
        <KnowledgeList
          key={scenario}
          sample
          entries={([later, earlier] as const).map((number) => {
            const response =
              number === later
                ? second
                  ? ("relevant" as const)
                  : null
                : scenario === "outdated"
                  ? ("outdated" as const)
                  : ("relevant" as const);
            const summary = number === later ? history : { count: 0 };
            return {
              number,
              reviewId: String(number),
              test,
              sources: [source],
              response,
              history: summary,
              preview: agentContext(summary, true, response),
              state: knowledgeState(response, summary),
            };
          })}
        />
      </section>
      <details className="evidence-more">
        <summary>
          <span className="fold" aria-hidden="true" />
          How to see evidence on your own reviews
        </summary>
        <PrioritySetup hosted demo />
        <p>
          For a local preview, run <code>ocra review --plan --test-evidence</code>. This shows test
          suggestions without running the tests.
        </p>
      </details>
    </section>
  );
}
