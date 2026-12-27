import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { agentContext, assessHistory } from "../../../src/shared/index.js";
import { FileTypeIcon } from "../pull/file-icon.js";

import { searchParam } from "../router.js";

const reason = {
  confirmed: "One more PR needs to confirm the same import.",
  changed: "The import changed. Earlier confirmations no longer apply.",
  expired: "The evidence aged past 90 days. Check the current link again.",
  outdated: "Outdated feedback stops reuse of earlier confirmations.",
};
type Scenario = keyof typeof reason;
const conditions = {
  serial: "One task at a time",
  pair: "Two tasks in parallel",
  parallel: "Three tasks in parallel",
  limited: "Two-task limit",
  sensitive: "Sensitive change",
};
type Mode = keyof typeof conditions;
function isMode(value: string | null): value is Mode {
  return !!value && Object.hasOwn(conditions, value);
}

// Rebuild a public replay from known controls. Never share the visitor's URL,
// which may include private query parameters or a fragment.
export function useDemoQueue(hono: boolean) {
  const [second, setSecond] = useState(() => searchParam("votes") === "2");
  const [mode, setMode] = useState<Mode>(() => {
    const value = searchParam("mode");
    return isMode(value) ? value : "serial";
  });
  const [scenario, setScenario] = useState<Scenario>(() => {
    const value = searchParam("change");
    return Object.keys(reason).find((key): key is Scenario => key === value) ?? "confirmed";
  });
  const url = new URL("/demo?view=evidence", location.origin);
  if (hono) url.searchParams.set("repo", "hono");
  if (second) url.searchParams.set("votes", "2");
  if (mode !== "serial") url.searchParams.set("mode", mode);
  if (scenario !== "confirmed") url.searchParams.set("change", scenario);
  function reset() {
    setMode("serial");
    setSecond(false);
    setScenario("confirmed");
  }
  return { mode, setMode, scenario, setScenario, second, setSecond, reset, link: url.href };
}

// The selections below the queue are recorded. This next PR and its tasks
// are synthetic, and the vote uses the same continuity checks as Insights.
export function InitialQueue({
  source,
  test,
  earlier,
  later,
  scenario,
  second,
  mode,
  onMode,
  onVote,
  onScenario,
  others,
}: {
  source: string;
  test: string;
  earlier: number;
  later: number;
  scenario: Scenario;
  second: boolean;
  mode: Mode;
  onMode: (mode: Mode) => void;
  onVote: () => void;
  onScenario: (scenario: Scenario) => void;
  others: [string, string];
}) {
  const reasonId = useId();
  const actions = [
    ["outdated", `Mark #${earlier} outdated`],
    ["changed", "Change import path"],
    ["expired", "Advance 91 days"],
  ] as const;
  const prior = assessHistory(
    (second ? [earlier, later] : [earlier]).map((number, index) => ({
      number,
      head: String(number),
      created: index,
      changed: scenario === "changed",
      ageDays: (scenario === "expired" ? 92 : 2) - index,
      decision: {
        at: index + 1,
        response: scenario === "outdated" && number === earlier ? "outdated" : "relevant",
      },
    })),
  );
  const limited = mode === "limited";
  const sensitive = mode === "sensitive";
  const moved = !limited && !sensitive && agentContext(prior, true, null) === "eligible";
  const first = sensitive ? "src/auth/validate.ts" : others[0];
  const queue = limited ? others : moved ? [source, ...others] : [first, others[1], source];
  const note = limited
    ? `The two-task limit left ${source} out of the plan. Confirmations cannot add it back.`
    : sensitive
      ? "This change touches authentication. ocra keeps the sensitive task first, even with two confirmations."
      : mode === "pair" && moved
        ? `With two slots, ${source} enters the first batch. ${others[1]} waits for a free slot.`
        : mode === "parallel"
          ? "All three tasks can start together. A higher queue position saves no waiting here."
          : moved
            ? "Two PRs confirmed the same import. This task can start without waiting for the other two."
            : reason[scenario];
  return (
    <section className="card simulation" aria-label="Simulated initial review">
      <div className="simulation-controls">
        <span className="small muted">Try it · Simulated feedback</span>
        <h2>Should this task move up?</h2>
        <p>
          <span className="mono">{test}</span> imports <span className="mono">{source}</span>. In #
          {earlier}, you marked this link {scenario === "outdated" ? "“Outdated”" : "“Relevant”"}.
        </p>
        <div className="check-actions">
          <Button
            size="sm"
            aria-describedby={reasonId}
            disabled={scenario !== "confirmed"}
            onClick={onVote}
          >
            {second ? `Undo confirmation on #${later}` : `Confirm #${later} too`}
          </Button>
        </div>
        <div className="check-actions">
          {actions.map(([key, label]) => {
            const active = scenario === key;
            return (
              <Button
                key={key}
                variant="outline"
                size="sm"
                aria-describedby={active ? reasonId : undefined}
                disabled={!active && scenario !== "confirmed"}
                onClick={() => onScenario(active ? "confirmed" : key)}
              >
                {active ? "Undo" : label}
              </Button>
            );
          })}
        </div>
        <label className="check-actions small">
          Review conditions
          <select
            className="input"
            value={mode}
            onChange={(event) => {
              if (isMode(event.target.value)) onMode(event.target.value);
            }}
            aria-describedby={reasonId}
          >
            {Object.entries(conditions).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="simulation-order" aria-live="polite" aria-atomic="true">
        <div className="check-label small muted">
          <span>Next PR · Simulated queue</span>
          <span>{limited ? "2 tasks · Limit reached" : "3 tasks · Same limit"}</span>
        </div>
        <h2>
          {limited
            ? "Outside the plan"
            : sensitive
              ? "Sensitive task first"
              : moved
                ? "Moved #3 → #1"
                : "Original order"}
        </h2>
        <ol aria-label="Review task order">
          {queue.map((path, i) => (
            <li key={path} className={source === path ? "queue-source" : undefined}>
              <span className="muted small">#{i + 1}</span>
              <FileTypeIcon name={path} />
              <span className="mono small">{path}</span>
              {mode === "pair" ? (
                <span className="small check-symbol">{i < 2 ? "First batch" : "Waits"}</span>
              ) : (
                source === path && (
                  <span className="small check-symbol">{moved ? "Was #3" : "Candidate"}</span>
                )
              )}
            </li>
          ))}
        </ol>
        <p id={reasonId} className="small">
          {note}
          {mode === "parallel" && !moved && ` ${reason[scenario]}`}
        </p>
      </div>
    </section>
  );
}
