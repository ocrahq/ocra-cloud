import GitMerge from "lucide-react/icons/git-merge";
import Wrench from "lucide-react/icons/wrench";
import type { ReactNode } from "react";
import type { ShipStepView } from "../../../src/shared/index.js";
import { EyesMark } from "../eyes.js";
import { ago, since } from "../format.js";

// What ocra did on a pull request in Ship mode, oldest first: each review,
// each fix round, the merge it armed as a person and the merge.

const short = (sha: string) => sha.slice(0, 7);

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function found(step: { critical: number; warning: number }): string {
  const parts = [
    ...(step.critical > 0 ? [plural(step.critical, "critical", "critical")] : []),
    ...(step.warning > 0 ? [plural(step.warning, "warning")] : []),
  ];
  return parts.length > 0 ? `found ${parts.join(" and ")}` : "nothing left to fix";
}

type Line = { key: string; mark: ReactNode; text: ReactNode; at: string };

function lines(steps: readonly ShipStepView[]): Line[] {
  let reviews = 0;
  let rounds = 0;
  return steps.map((step) => ({ key: `${step.kind}@${step.at}`, ...line(step) }));

  function line(step: ShipStepView): Omit<Line, "key"> {
    switch (step.kind) {
      case "reviewed": {
        const again = reviews++ > 0;
        return {
          mark: <EyesMark size={14} />,
          text: (
            <>
              Reviewed <code>{short(step.head)}</code>
              {again ? " again" : ""}, {found(step)}
            </>
          ),
          at: step.at,
        };
      }
      case "fixed": {
        rounds++;
        const left = step.left > 0 ? `, ${step.left} left for a person` : "";
        return {
          mark: <Wrench size={14} aria-hidden="true" />,
          text: (
            <>
              Round {rounds} fixed {plural(step.fixed, "finding")}
              {left}
              {step.commit && (
                <>
                  {" "}
                  in <code>{short(step.commit)}</code>
                </>
              )}
            </>
          ),
          at: step.at,
        };
      }
      case "merge_armed":
        return {
          mark: <GitMerge size={14} aria-hidden="true" />,
          text: `Set to merge when ready as ${step.by}`,
          at: step.at,
        };
      case "merged":
        return {
          mark: <GitMerge size={14} aria-hidden="true" />,
          text: step.by ? `Merged as ${step.by}` : "Merged",
          at: step.at,
        };
    }
  }
}

export function ShipSteps(props: { steps: readonly ShipStepView[] }) {
  if (props.steps.length === 0) return null;
  return (
    <ol className="ship-steps" aria-label="What ocra did">
      {lines(props.steps).map((line) => (
        <li key={line.key} className="ship-step">
          <span className="ship-step-mark">{line.mark}</span>
          <span className="ship-step-text">{line.text}</span>
          <time className="ship-step-at" dateTime={line.at} title={ago(line.at)}>
            {since(line.at)}
          </time>
        </li>
      ))}
    </ol>
  );
}
