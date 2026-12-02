import { Button } from "@/components/ui/button";
import type { PullActionOutcome, PullDraftView } from "../../../src/shared/index.js";
import { api } from "../api.js";
import { useRead } from "../cache.js";
import { useAction } from "../ui.js";

type Pull = { platform: string; repo: string; number: number };

/** Whether an open pull request is a draft, and the change of that as the signed-in user; `draft` null when it is not open or not read yet. */
export function usePullDraft(pull: Pull, onDone: (o: PullActionOutcome) => void) {
  const query = new URLSearchParams({ ...pull, number: String(pull.number) });
  const { data, reload } = useRead<PullDraftView>(`/pulls/draft?${query}`);
  const set = useAction((draft: boolean) =>
    api<{ outcome: PullActionOutcome }>("/pulls/draft", {
      method: "POST",
      body: JSON.stringify({ ...pull, draft }),
    }),
  );
  const draft = data?.state === "open" ? data.draft : null;
  const flip = async () => {
    if (draft === null) return;
    const r = await set.run(!draft);
    if (!r) return;
    onDone(r.outcome);
    if (r.outcome === "done") reload();
  };
  return { draft, busy: set.busy, flip };
}

/** A draft's way out, in the head: the page's next step when nothing else is. */
export function MarkReady(props: {
  pull: Pull;
  primary: boolean;
  onDone: (o: PullActionOutcome) => void;
}) {
  const { draft, busy, flip } = usePullDraft(props.pull, props.onDone);
  if (!draft) return null;
  return (
    <Button variant={props.primary ? "default" : "outline"} loading={busy} onClick={flip}>
      Mark ready for review
    </Button>
  );
}
