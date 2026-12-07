import { type ReactNode, useEffect, useRef, useState } from "react";
import { Status, type StatusTone } from "@/components/status";
import { Button } from "@/components/ui/button";
import { MenuCheckboxItem, MenuSeparator } from "@/components/ui/menu";
import type {
  MergeIntentReason,
  MergeIntentState,
  MergeMethod,
  MergeWhenReadyAnswer,
  MergeWhenReadyOutcome,
  MergeWhenReadyView,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { ago } from "../format.js";
import { useAction, useLoad } from "../ui.js";
import { MergeSplit } from "./merge-split.js";
import { OUTCOME } from "./outcome.js";

// Merge when ready: the platform's own auto-merge, or this server merging
// it as the user once the platform, the pre-merge checks and ocra's review
// of the head allow it.

const STATE: Record<MergeIntentState, { text: string; tone: StatusTone }> = {
  armed: { text: "Armed", tone: "ok" },
  merging: { text: "Merging", tone: "ok" },
  merged: { text: "Merged", tone: "quiet" },
  closed: { text: "Closed unmerged", tone: "quiet" },
  disarmed: { text: "Stopped", tone: "warn" },
  cancelled: { text: "Cancelled", tone: "quiet" },
  failed: { text: "Stopped", tone: "err" },
};

const REASON: Record<MergeIntentReason, string> = {
  waiting_platform: "Waiting for required checks, approvals or a clean merge.",
  waiting_checks: "Waiting for the pre-merge checks.",
  checks_failed: "A blocking pre-merge check fails.",
  unresolved_threads: "Waiting for its review threads to be resolved.",
  blocking_review: "ocra's review of this head has a critical finding.",
  head_moved: "The pull request gained commits.",
  refused: "The platform refused the merge.",
  no_token: "Connect the platform again.",
  unreachable: "The platform did not answer; it is tried again on its next event.",
};

const ANSWER: Record<MergeWhenReadyOutcome, string> = {
  ...OUTCOME,
  unavailable: "Auto-merge is off for this repository, and this server cannot stand in.",
  ready: "It can merge now: merge it directly.",
  merging: "A merge of it is under way.",
};

type Pull = { platform: string; repo: string; number: number };

export function MergeWhenReady(props: {
  pull: Pull;
  head: string;
  method: MergeMethod;
  label: Record<MergeMethod, string>;
  /** Whether it can still be armed: not once it can merge now. */
  arm?: boolean;
  /** The menu's items after its own: the methods, and merging now instead. */
  options?: ReactNode;
  /** A small button that leaves the next step to the page's head. */
  compact?: boolean;
  /** Counts up to read again at the same head. */
  rev?: number | undefined;
  /** Called when arming immediately merges the pull request. */
  onMerged?: (() => void) | undefined;
}) {
  const q = new URLSearchParams({ ...props.pull, number: String(props.pull.number) }).toString();
  const { data, reload } = useLoad(
    () => api<MergeWhenReadyView>(`/pulls/merge-when-ready?${q}`),
    [q, props.head],
  );
  const seenRev = useRef(props.rev);
  useEffect(() => {
    if (seenRev.current === props.rev) return;
    seenRev.current = props.rev;
    reload();
  }, [props.rev, reload]);
  const { method } = props;
  const [local, setLocal] = useState<{
    q: string;
    keep: boolean;
    said: MergeWhenReadyOutcome | null;
  }>({ q, keep: false, said: null });
  const keep = local.q === q ? local.keep : false;
  const said = local.q === q ? local.said : null;
  const setKeep = (next: boolean) =>
    setLocal((s) => ({ q, keep: next, said: s.q === q ? s.said : null }));
  const write = useAction((verb: "POST" | "DELETE", body: unknown) =>
    api<MergeWhenReadyAnswer>("/pulls/merge-when-ready", {
      method: verb,
      body: JSON.stringify(body),
    }),
  );
  const send = async (verb: "POST" | "DELETE") => {
    const body =
      verb === "POST" ? { ...props.pull, method, head: props.head, keepOnPush: keep } : props.pull;
    const r = await write.run(verb, body);
    if (!r) return;
    setLocal((s) => ({ q, keep: s.q === q ? s.keep : false, said: r.outcome }));
    if (r.intent?.state === "merged") props.onMerged?.();
    reload();
  };
  const intent = data?.intent;
  const live = intent && (intent.state === "armed" || intent.state === "merging");
  if (props.arm === false && !intent) return null;
  return (
    <section className="stack merge-when-ready" aria-label="Merge when ready">
      {intent && (
        <div className="row-gap checks-head">
          <span className="grow">Merge when ready</span>
          <Status tone={STATE[intent.state].tone}>{STATE[intent.state].text}</Status>
        </div>
      )}
      {live && (
        <span className="subtle small">
          {props.label[intent.method]}, set by {intent.armedBy} {ago(intent.armedAt)}
          {intent.keepOnPush ? ", kept on new commits" : ""}.
        </span>
      )}
      {intent?.reason && <span className="subtle small">{REASON[intent.reason]}</span>}
      {live ? (
        <Button
          type="button"
          variant="outline"
          size={props.compact ? "sm" : "default"}
          loading={write.busy}
          onClick={() => send("DELETE")}
        >
          Cancel merge when ready
        </Button>
      ) : (
        props.arm !== false && (
          <MergeSplit
            size={props.compact ? "sm" : undefined}
            options={
              <>
                <MenuCheckboxItem checked={keep} closeOnClick={false} onCheckedChange={setKeep}>
                  Keep armed on new commits
                </MenuCheckboxItem>
                {props.options && <MenuSeparator />}
                {props.options}
              </>
            }
          >
            <Button
              type="button"
              variant="outline"
              size={props.compact ? "sm" : "default"}
              className={props.compact ? undefined : "grow"}
              loading={write.busy}
              onClick={() => send("POST")}
            >
              Merge when ready
            </Button>
          </MergeSplit>
        )
      )}
      {said && said !== "done" && (
        <p className="error small m-0" role="status">
          {ANSWER[said]}
        </p>
      )}
      {write.error !== null && (
        <p className="error" role="alert">
          Could not change it: {why(write.error)}.
        </p>
      )}
    </section>
  );
}
