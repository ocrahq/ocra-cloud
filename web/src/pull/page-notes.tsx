import type { CodePlatformKind, PullState } from "../../../src/shared/index.js";
import { PULL_NOUN } from "../platform-names.js";

/** What the page cannot do for this pull request: act on a settled one, or read all of a large one. */
export function PullPageNotes(props: {
  platform: CodePlatformKind;
  state: PullState | null;
  truncated: boolean;
}) {
  const noun = PULL_NOUN[props.platform].toLowerCase();
  return (
    <>
      {(props.state === "merged" || props.state === "closed") && (
        <p className="muted small">
          This {noun} is {props.state}: you can still comment on it, but not approve or merge it.
        </p>
      )}
      {props.truncated && (
        <p className="muted small">
          This {noun} has more changes than one page reads; the rest are on the platform.
        </p>
      )}
    </>
  );
}
