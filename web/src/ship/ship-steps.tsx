import GitMerge from "lucide-react/icons/git-merge";
import Wrench from "lucide-react/icons/wrench";
import type { ReactNode } from "react";
import type { ShipStepView } from "../../../src/shared/index.js";
import { OcraLogo } from "../eyes.js";
import { ago, since } from "../format.js";

// What ocra did on a pull request in Ship mode, oldest first: each review,
// each fix round, the merge it armed as a person and the merge. A review
// wears ocra's logo, a fix and a merge their own icons; only what a review
// found carries colour, by severity.

const short = (sha: string) => sha.slice(0, 7);

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Sha(props: { sha: string }) {
  return (
    <code className="ship-sha" title={props.sha}>
      {short(props.sha)}
    </code>
  );
}

function Tag(props: { tone: "warn" | "err" | "quiet"; children: ReactNode }) {
  return <span className={`ship-tag ship-tag-${props.tone}`}>{props.children}</span>;
}

function found(step: { critical: number; warning: number }): ReactNode {
  if (step.critical === 0 && step.warning === 0) return <Tag tone="quiet">Nothing to fix</Tag>;
  return (
    <>
      {step.critical > 0 && <Tag tone="err">{plural(step.critical, "critical", "critical")}</Tag>}
      {step.critical > 0 && step.warning > 0 && <span className="ship-tag-sep">·</span>}
      {step.warning > 0 && <Tag tone="warn">{plural(step.warning, "warning")}</Tag>}
    </>
  );
}

type Line = {
  key: string;
  /** A step other than a review, drawn with its own icon instead of ocra's logo. */
  mark?: ReactNode;
  text: ReactNode;
  meta?: ReactNode;
  at: string;
};

function lines(steps: readonly ShipStepView[]): Line[] {
  return steps.map((step) => ({ key: `${step.kind}@${step.at}`, at: step.at, ...line(step) }));

  function line(step: ShipStepView): Omit<Line, "key" | "at"> {
    switch (step.kind) {
      case "reviewed":
        return {
          text: (
            <>
              Reviewed <Sha sha={step.head} />
            </>
          ),
          meta: found(step),
        };
      case "fixed":
        return {
          mark: <Wrench size={12} aria-hidden="true" />,
          text: (
            <>
              Fixed {plural(step.fixed, "finding")}
              {step.commit && (
                <>
                  {" "}
                  in <Sha sha={step.commit} />
                </>
              )}
            </>
          ),
          meta: step.left > 0 && <Tag tone="quiet">{step.left} left for you</Tag>,
        };
      case "merge_armed":
        return {
          mark: <GitMerge size={12} aria-hidden="true" />,
          text: (
            <>
              Set to merge as <strong>{step.by}</strong>
            </>
          ),
        };
      case "merged":
        return {
          mark: <GitMerge size={12} aria-hidden="true" />,
          text: step.by ? (
            <>
              Merged as <strong>{step.by}</strong>
            </>
          ) : (
            "Merged"
          ),
        };
    }
  }
}

/** The steps, and while a fix round runs, that round as the last, live one. */
export function ShipSteps(props: { steps: readonly ShipStepView[]; live?: number | null }) {
  if (props.steps.length === 0 && !props.live) return null;
  return (
    <ol className="ship-log" aria-label="What ocra did">
      {lines(props.steps).map((line) => (
        <li key={line.key} className="ship-step">
          <span className={line.mark ? "ship-node ship-node-other" : "ship-node"}>
            {line.mark ?? <OcraLogo size={20} />}
          </span>
          <span className="ship-step-body">
            <span className="ship-step-text">{line.text}</span>
            {line.meta && <span className="ship-step-meta">{line.meta}</span>}
          </span>
          <time className="ship-step-at" dateTime={line.at} title={ago(line.at)}>
            {since(line.at)}
          </time>
        </li>
      ))}
      {props.live ? (
        <li className="ship-step">
          <span className="ship-node ship-node-other ship-node-live">
            <Wrench size={12} aria-hidden="true" />
          </span>
          <span className="ship-step-body">
            <span className="shimmer-text">Fixing round {props.live}</span>
          </span>
          <span className="ship-step-at">now</span>
        </li>
      ) : null}
    </ol>
  );
}
