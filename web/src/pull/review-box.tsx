import type { LucideIcon } from "lucide-react";
import Check from "lucide-react/icons/check";
import CircleCheck from "lucide-react/icons/circle-check";
import FilePenLine from "lucide-react/icons/file-pen-line";
import MessageSquare from "lucide-react/icons/message-square";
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

const VERDICT: Record<PullVerdict, { label: string; icon: LucideIcon }> = {
  comment: { label: "Comment", icon: MessageSquare },
  approve: { label: "Approve", icon: CircleCheck },
  request_changes: { label: "Request changes", icon: FilePenLine },
};

type Ref = { platform: CodePlatformKind; repo: string; number: number };

export function ReviewBox(props: {
  data: PullFilesView;
  pull: Ref;
  pending: LineComment[];
  /** The viewer wrote the pull request on a platform that takes no verdict from its author. */
  own?: boolean;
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
      onClose={props.onClose}
      onSubmit={submit}
      foot={
        <>
          <Button type="button" variant="destructive-outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={verdict === "approve" ? "success" : "default"}
            loading={send.busy}
            disabled={send.busy || empty}
          >
            {only ? "Comment" : VERDICT[verdict].label}
          </Button>
        </>
      }
    >
      {!only && (
        <fieldset className="verdicts" aria-label="Verdict">
          {verdicts.map((v) => {
            const { label, icon: Icon } = VERDICT[v];
            return (
              <label key={v} className={`verdict${verdict === v ? " is-picked" : ""}`}>
                <input
                  type="radio"
                  className="sr-only"
                  name="verdict"
                  value={v}
                  checked={verdict === v}
                  onChange={() => setVerdict(v)}
                />
                <Icon size={16} aria-hidden="true" />
                <span className="verdict-label">{label}</span>
                {verdict === v && <Check size={16} className="verdict-mark" aria-hidden="true" />}
              </label>
            );
          })}
        </fieldset>
      )}
      <div className="review-field">
        <textarea
          aria-label="Review note"
          placeholder={verdict === "approve" ? "Note (optional)" : "Feedback"}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {props.pending.length > 0 && (
          <span className="review-field-foot">{count(props.pending.length, "line comment")}</span>
        )}
      </div>
      {send.error !== null && (
        <p className="error m-0" role="alert">
          Could not send the review: {why(send.error)}.
        </p>
      )}
    </Dialog>
  );
}
