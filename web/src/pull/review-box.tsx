import { type SubmitEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  CodePlatformKind,
  LineComment,
  PullActionOutcome,
  PullFilesView,
  PullVerdict,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { Dialog } from "../dialog.js";
import { count } from "../format.js";
import { useAction } from "../ui.js";

// The user's review of the pull request: a verdict, a note and the line
// comments made on the diff, sent together against the head the page read.

const VERDICT: Record<PullVerdict, { label: string; means: string }> = {
  comment: { label: "Comment", means: "Feedback without a verdict" },
  approve: { label: "Approve", means: "It can merge as it is" },
  request_changes: { label: "Request changes", means: "It needs changes before it merges" },
};

type Ref = { platform: CodePlatformKind; repo: string; number: number };

export function ReviewBox(props: {
  data: PullFilesView;
  pull: Ref;
  pending: LineComment[];
  /** Whether the diff shown is the whole one, whose lines take comments. */
  wholeDiff: boolean;
  /** The viewer wrote the pull request on a platform that takes no verdict from its author. */
  own?: boolean;
  /** Merged or closed: it takes comments, not verdicts. */
  settled?: boolean;
  open: boolean;
  onClose: () => void;
  onDone: (o: PullActionOutcome) => void;
}) {
  const verdicts = props.own
    ? props.data.verdicts.filter((v) => v === "comment")
    : props.data.verdicts;
  const [verdict, setVerdict] = useState<PullVerdict>(verdicts[0] ?? "comment");
  const [body, setBody] = useState("");
  const send = useAction(() =>
    api<{ outcome: PullActionOutcome }>("/pulls/review", {
      method: "POST",
      body: JSON.stringify({
        ...props.pull,
        verdict,
        body,
        head: props.data.head,
        comments: props.pending,
      }),
    }),
  );
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const r = await send.run();
    if (!r) return;
    if (r.outcome === "done") setBody("");
    props.onClose();
    props.onDone(r.outcome);
  };
  const empty = verdict !== "approve" && !body.trim() && props.pending.length === 0;
  // The note typed so far is kept while the window is closed, to look at the diff again.
  if (!props.open) return null;
  const only = verdicts.length === 1;
  return (
    <Dialog
      title={only ? "Comment on this pull request" : "Submit your review"}
      note={
        props.settled
          ? "It is no longer open, so a review can only comment."
          : only && props.own
            ? "Your own pull request takes comments, not a verdict."
            : undefined
      }
      onClose={props.onClose}
      onSubmit={submit}
      foot={
        <>
          <span className="subtle small grow">
            {props.pending.length === 0
              ? props.wholeDiff
                ? "Click a line number in the diff to comment on a line."
                : "Line comments are made on the whole diff."
              : `${count(props.pending.length, "line comment")} ${props.pending.length === 1 ? "goes" : "go"} with it.`}
          </span>
          <Button type="button" variant="ghost" onClick={props.onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={verdict === "approve" ? "success" : "default"}
            disabled={send.busy || empty}
          >
            {only ? "Comment" : VERDICT[verdict].label}
          </Button>
        </>
      }
    >
      {!only && (
        <fieldset className="verdicts" aria-label="Verdict">
          {verdicts.map((v) => (
            <label key={v} className={`verdict${verdict === v ? " is-picked" : ""}`}>
              <input
                type="radio"
                name="verdict"
                value={v}
                checked={verdict === v}
                onChange={() => setVerdict(v)}
              />
              <span className="verdict-label">{VERDICT[v].label}</span>
              <span className="subtle small">{VERDICT[v].means}</span>
            </label>
          ))}
        </fieldset>
      )}
      <textarea
        className="input review-note"
        aria-label="Review note"
        placeholder={verdict === "approve" ? "Add a note (optional)" : "Write your feedback"}
        rows={5}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {send.error !== null && (
        <p className="error m-0" role="alert">
          Could not send the review: {why(send.error)}.
        </p>
      )}
    </Dialog>
  );
}
