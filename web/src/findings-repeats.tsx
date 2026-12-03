import Repeat2 from "lucide-react/icons/repeat-2";
import { ago } from "./format.js";
import { findingPath } from "./pages/finding-target.js";
import { Link } from "./router.js";

// One issue that review runs keep reporting is one row of the findings list,
// not one per run. A model quotes the code it is about differently from run
// to run, so two findings are one issue on the same fingerprint, or on the
// same file and title; both only within one repository and one status, so a
// group's decision is the same for every finding in it.

type Repeatable = {
  id: string;
  repoHash: string;
  fingerprint: string;
  file: string;
  title: string;
  status: string;
};

/** The newest finding of an issue first, then the earlier runs' findings of it, newest first. */
export type Issue<T> = { latest: T; earlier: T[] };

const sameIssue = (a: Repeatable, b: Repeatable) =>
  a.repoHash === b.repoHash &&
  a.status === b.status &&
  (a.fingerprint === b.fingerprint || (a.file === b.file && a.title === b.title));

/** Findings newest first, grouped by issue in the order each issue was last found. */
export function issuesOf<T extends Repeatable>(findings: readonly T[]): Issue<T>[] {
  const issues: Issue<T>[] = [];
  for (const f of findings) {
    const issue = issues.find((i) => sameIssue(i.latest, f));
    if (issue) issue.earlier.push(f);
    else issues.push({ latest: f, earlier: [] });
  }
  return issues;
}

export const idsOf = (issue: Issue<{ id: string }>) => [
  issue.latest.id,
  ...issue.earlier.map((f) => f.id),
];

type Run = {
  id: string;
  reviewId: string;
  createdAt: string;
  prNumber: number | null;
  place: string;
};

/** How many runs reported an issue, opening to each earlier run's finding. */
export function Repeats(props: { runs: Run[]; open: boolean; toggle: () => void }) {
  return (
    <div className="finding-repeats">
      <button
        type="button"
        className="finding-repeats-toggle"
        aria-expanded={props.open}
        onClick={props.toggle}
      >
        <Repeat2 size={14} aria-hidden="true" />
        Found in {props.runs.length + 1} runs
      </button>
      {props.open && (
        <ul>
          {props.runs.map((f) => (
            <li key={f.id}>
              <Link to={findingPath(f.reviewId, f.id)}>{ago(f.createdAt)}</Link>
              <span className="mono subtle">{f.place}</span>
              {f.prNumber !== null && <span className="subtle">#{f.prNumber}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
