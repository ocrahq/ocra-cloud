import { useState } from "react";
import {
  type FindingInsightRow,
  type FindingInsightsView,
  MAX_RULE_ROWS,
} from "../../../src/shared/index.js";
import { count, num } from "../format.js";
import { StackTable } from "../stack-table.js";
import { reviewerLabel } from "../trace/model.js";
import { CellName, CountCell, Seg } from "../ui.js";

// The shared findings and how often they were right, one table read by one
// dimension at a time: who found them, how severe, how checked, of what
// category, under which rule.

const rate = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);
/** A share of the findings someone reacted to, with how many that is. */
const reacted = (r: number | null, of: number) => (r === null ? "–" : `${rate(r)} of ${num(of)}`);

/** A vocabulary word ("warning", "verified") as a label. */
const sentence = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

/** A rule's row as `<id> (<kind>)`: its key is `<kind>:<id>`, and an id holds no colon. */
const ruleName = (key: string) => {
  const at = key.indexOf(":");
  return `${key.slice(at + 1)} (${key.slice(0, at)})`;
};

function otherRules(rest: FindingInsightsView["otherRules"]) {
  if (!rest) return undefined;
  return `And ${count(rest.rules, "more rule")}, with ${count(rest.total, "finding")}: ${rate(rest.acceptanceRate)} accepted.`;
}

type Dimension = {
  id: string;
  label: string;
  column: string;
  rows: FindingInsightRow[];
  none: string;
  name?: (key: string) => string;
  /** A line under the table, for the rows it leaves out. */
  more?: string | undefined;
};

const dimensions = (data: FindingInsightsView): Dimension[] =>
  [
    {
      id: "reviewer",
      label: "Reviewer",
      column: "Reviewer",
      rows: data.byReviewer,
      none: "(none)",
      name: reviewerLabel,
    },
    {
      id: "severity",
      label: "Severity",
      column: "Severity",
      rows: data.bySeverity,
      none: "(none)",
      name: sentence,
    },
    {
      id: "verification",
      label: "Verification",
      column: "Verification",
      rows: data.byVerification,
      none: "Not verified",
      name: sentence,
    },
    {
      id: "category",
      label: "Category",
      column: "Category (top 20)",
      rows: data.byCategory,
      none: "No category",
    },
    {
      id: "rule",
      label: "Rule",
      column: `Rule or learning (top ${MAX_RULE_ROWS})`,
      rows: data.byRule,
      none: "No rule named",
      name: ruleName,
      more: otherRules(data.otherRules),
    },
  ].filter((d) => d.rows.length > 0);

export function Breakdowns(props: { data: FindingInsightsView }) {
  const shown = dimensions(props.data);
  const [picked, setPicked] = useState("reviewer");
  const by = shown.find((d) => d.id === picked) ?? shown[0];
  if (!by) return null;
  // The reaction columns say nothing until a comment got one.
  const reactions = by.rows.some((r) => r.reacted > 0);
  return (
    <div className="section card">
      <div className="card-head">
        <h2>Findings by</h2>
        <Seg
          label="Findings by"
          value={by.id}
          onChange={setPicked}
          options={shown.map((d) => ({ value: d.id, label: d.label }))}
        />
      </div>
      <StackTable key={by.id}>
        <table className="insights-table">
          <thead>
            <tr>
              <th>{by.column}</th>
              <th className="num" title="Shared findings: one for each review that reported it">
                Findings
              </th>
              <th className="num hide-narrow">Open</th>
              <th
                className="num"
                title="Marked fixed in any way: in Findings, by committing ocra's fix or a suggestion, or not found again on a later review"
              >
                Fixed
              </th>
              <th className="num hide-narrow">Dismissed</th>
              <th className="num">Accepted</th>
              {reactions && (
                <>
                  <th
                    className="num hide-narrow"
                    title="Of the findings whose comment got a reaction"
                  >
                    Upvoted
                  </th>
                  <th
                    className="num hide-narrow"
                    title="Of the findings whose comment got a reaction"
                  >
                    Downvoted
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {by.rows.map((r) => (
              <tr key={r.key ?? ""}>
                <td>
                  {r.key ? (by.name ?? String)(r.key) : <span className="subtle">{by.none}</span>}
                </td>
                <CountCell n={r.total} name="Findings" />
                <CountCell n={r.open} name="Open" className="hide-narrow" />
                <CountCell n={r.fixed} name="Fixed" />
                <CountCell n={r.dismissed} name="Dismissed" className="hide-narrow" />
                <td className="num">
                  <CellName>Accepted</CellName>
                  {rate(r.acceptanceRate)}
                </td>
                {reactions && (
                  <>
                    <td className="num hide-narrow">
                      <CellName>Upvoted</CellName>
                      {reacted(r.thumbsUpRate, r.reacted)}
                    </td>
                    <td className="num hide-narrow">
                      <CellName>Downvoted</CellName>
                      {reacted(r.downvoteRate, r.reacted)}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </StackTable>
      {by.more && <p className="card-pad muted small m-0">{by.more}</p>}
    </div>
  );
}
