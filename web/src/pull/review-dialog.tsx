import { type KeyboardEvent, type SubmitEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  CodePlatformKind,
  LineComment,
  PullActionOutcome,
  PullFilesView,
  PullVerdict,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { Choices } from "../choices.js";
import { Dialog } from "../dialog.js";
import { count } from "../format.js";
import { useAction } from "../ui.js";

// The user's review of the pull request, in a dialog over the page: a note, a
// verdict where the platform takes one, and the line comments made on the
// diff, sent together against the head the page read. Where no verdict can be
// given (a settled pull request, or one's own where the platform takes none
// from its author) it is a comment, and named so.

const VERDICT: Record<PullVerdict, { name: string; says: string }> = {
  comment: { name: "Comment", says: "Leave feedback without a verdict." },
  approve: { name: "Approve", says: "These changes are ready to merge." },
  request_changes: { name: "Request changes", says: "Something must change before this merges." },
};

type Ref = { platform: CodePlatformKind; repo: string; number: number };

/** The verdicts the viewer can give: on their own pull request, a platform that takes none from its author leaves a comment. */
export function reviewVerdicts(data: PullFilesView, own: boolean): PullVerdict[] {
  return own ? data.verdicts.filter((v) => v === "comment") : [...data.verdicts];
}

/** What opens the review: a review where a verdict can be given, a comment where none can. */
export const reviewName = (verdicts: readonly PullVerdict[]) =>
  verdicts.length > 1 ? "Review changes" : "Comment";

export function ReviewDialog(props: {
  data: PullFilesView;
  pull: Ref;
  verdicts: PullVerdict[];
  pending: LineComment[];
  /** Whether the diff shown is the whole one, whose lines take comments. */
  wholeDiff: boolean;
  open: boolean;
  onClose: () => void;
  onDone: (o: PullActionOutcome) => void;
}) {
  const { verdicts } = props;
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
  const empty = verdict !== "approve" && !body.trim() && props.pending.length === 0;
  const submit = async () => {
    if (send.busy || empty) return;
    const r = await send.run();
    if (!r) return;
    if (r.outcome === "done") setBody("");
    props.onClose();
    props.onDone(r.outcome);
  };
  // The note typed so far is kept while the dialog is closed, to look at the diff again.
  if (!props.open) return null;
  const choosing = verdicts.length > 1;
  const lines =
    props.pending.length > 0
      ? `${count(props.pending.length, "line comment")} ${props.pending.length === 1 ? "goes" : "go"} with it.`
      : props.wholeDiff
        ? "To comment on a line, click its number in the diff."
        : "Line comments are made on the whole diff.";
  return (
    <Dialog
      title={choosing ? "Review changes" : "Comment"}
      heading={choosing ? "Review changes" : "Comment on this pull request"}
      onClose={props.onClose}
      onSubmit={(e: SubmitEvent) => {
        e.preventDefault();
        void submit();
      }}
      foot={
        <>
          <span className="subtle small grow">{lines}</span>
          <Button type="button" variant="ghost" onClick={props.onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={verdict === "approve" ? "success" : "default"}
            disabled={send.busy || empty}
          >
            {choosing ? "Submit review" : "Comment"}
          </Button>
        </>
      }
    >
      <div className="stack">
        <textarea
          className="input review-note"
          aria-label={choosing ? "Review note" : "Comment"}
          placeholder={
            choosing
              ? verdict === "approve"
                ? "Leave a note (optional for an approval)"
                : "Leave a note"
              : "Leave a comment"
          }
          rows={6}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        {choosing && (
          <Choices label="Verdict" value={verdict} onChange={setVerdict}>
            {verdicts.map((v) => ({ value: v, ...VERDICT[v] }))}
          </Choices>
        )}
        {send.error !== null && (
          <p className="error m-0" role="alert">
            Could not send the review: {why(send.error)}.
          </p>
        )}
      </div>
    </Dialog>
  );
}
