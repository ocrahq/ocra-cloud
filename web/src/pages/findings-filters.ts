import type { FindingRule, Severity } from "../../../src/shared/index.js";
import { ruleName } from "../finding-rule.js";
import type { FilterDimension } from "../list-filter.js";
import type { Filters } from "./Findings.js";

const SEVERITIES: { value: Severity; label: string }[] = [
  { value: "critical", label: "Critical" },
  { value: "warning", label: "Warning" },
  { value: "suggestion", label: "Suggestion" },
];
const VERIFIED = [
  { value: "confirmed", label: "Confirmed" },
  { value: "uncertain", label: "Uncertain" },
  { value: "unchecked", label: "Unchecked" },
  { value: "none", label: "Not verified" },
];

/** The findings list's filters other than status; repositories and rules are those of the rows listed. */
export function filterDimensions(
  filters: Filters,
  rows: readonly { rule: FindingRule }[],
  repos: readonly (readonly [string, string])[],
): FilterDimension[] {
  const rules = new Map(
    rows.flatMap((r) =>
      r.rule ? [[`${r.rule.kind}:${r.rule.id}`, ruleName(r.rule)] as const] : [],
    ),
  );
  return [
    { key: "severity", label: "Severity", value: filters.severity, options: SEVERITIES },
    { key: "verification", label: "Verified", value: filters.verification, options: VERIFIED },
    {
      key: "repo",
      label: "Repository",
      value: filters.repo,
      options: repos.map(([value, label]) => ({ value, label })),
    },
    {
      key: "rule",
      label: "Rule",
      value: filters.rule,
      options: [
        { value: "none", label: "No rule named" },
        ...[...rules].map(([value, label]) => ({ value, label })),
      ],
    },
  ];
}
