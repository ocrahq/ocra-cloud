import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  CodePlatformKind,
  MergeMethod,
  PullActionOutcome,
  PullFilesView,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { PLATFORM_NAME } from "../platform-names.js";
import { useAction } from "../ui.js";
import { MERGE_ID } from "./commands.js";
import { methodLabels } from "./merge-method.js";
import { MergeSplit } from "./merge-split.js";

type Ref = { platform: CodePlatformKind; repo: string; number: number };

/** Where the platform resolves a pull request's conflicts: GitHub's own page for it, else the pull request. */
const conflictsPage = (platform: CodePlatformKind, url: string) =>
  platform === "github" ? `${url}/conflicts` : url;

/** The head's way to the merge card, in ink: green is the card's own button, the one that merges. */
export function MergeStep(props: { queues: boolean }) {
  return <Button render={<a href={`#${MERGE_ID}`} />}>{props.queues ? "Queue" : "Merge"}</Button>;
}

/** Merge now, after one confirmation: the platform refuses what it does not allow. */
export function MergeNow(props: {
  data: PullFilesView;
  pull: Ref;
  method: MergeMethod;
  /** Whether merging is the pull request's next step. */
  primary: boolean;
  /** Whether it conflicts with its base, which no merge gets past. */
  conflicts: boolean;
  /** The menu's items beside the button: how it merges. */
  options?: ReactNode;
  /** A quiet, small button: the rail's, while the head holds the next step. */
  compact?: boolean;
  onDone: (o: PullActionOutcome) => void;
}) {
  const label = methodLabels(props.pull.platform);
  const [asking, setAsking] = useState(false);
  const button = (
    <Button
      variant={props.primary ? "success" : "outline"}
      size={props.compact ? "sm" : "default"}
      className={props.compact ? undefined : "grow"}
      disabled={props.conflicts}
      onClick={() => setAsking(true)}
    >
      Merge
    </Button>
  );
  const merge = useAction(() =>
    api<{ outcome: PullActionOutcome }>("/pulls/merge", {
      method: "POST",
      body: JSON.stringify({ ...props.pull, method: props.method, head: props.data.head }),
    }),
  );
  const confirm = async () => {
    const r = await merge.run();
    setAsking(false);
    if (r) props.onDone(r.outcome);
  };
  return (
    <>
      {asking ? (
        <div className="row-gap">
          <Button variant="success" className="grow" disabled={merge.busy} onClick={confirm}>
            Confirm: {label[props.method].toLowerCase()}
          </Button>
          <Button variant="outline" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </div>
      ) : props.options ? (
        <MergeSplit
          options={props.options}
          variant={props.primary ? "success" : "outline"}
          size={props.compact ? "sm" : undefined}
        >
          {button}
        </MergeSplit>
      ) : (
        button
      )}
      {!asking && !props.compact && (
        <span className="subtle small merge-method">{label[props.method]}</span>
      )}
      {props.conflicts && !asking && (
        <p className="subtle small m-0">
          It conflicts with its base branch. Resolve the conflicts with ocra above
          {props.data.url ? (
            <>
              {" or "}
              <a
                href={conflictsPage(props.pull.platform, props.data.url)}
                target="_blank"
                rel="noopener noreferrer"
              >
                on {PLATFORM_NAME[props.pull.platform]}
              </a>
            </>
          ) : null}
          , then merge.
        </p>
      )}
      {merge.error !== null && (
        <p className="error" role="alert">
          Could not merge: {why(merge.error)}.
        </p>
      )}
    </>
  );
}
