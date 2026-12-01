import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PullActionOutcome,
  PullThreadsView,
  ReviewThreadView,
} from "../../../src/shared/index.js";
import { api } from "../api.js";
import { useRead } from "../cache.js";
import { useToast } from "../toast.js";
import { useBatch } from "./batch.js";
import { OUTCOME } from "./outcome.js";

// A pull request's review threads as the page shows them: read once, with
// each resolve and reply shown at once and taken back if the platform
// refuses. The panel above the diff and the threads on its lines share it,
// so a step taken in one shows in the other.

export type Pull = { platform: string; repo: string; number: number };
type Answer = { outcome: PullActionOutcome };

export const postThreads = (path: string, body: unknown) =>
  api<Answer>(`/pulls/${path}`, { method: "POST", body: JSON.stringify(body) });

/**
 * What this page did ahead of the platform's answer, laid over what it read.
 * A step the platform took stays until a read newer than `seen` replaces it,
 * so nothing flickers back while the page reads again.
 */
type Step = {
  thread: string;
  resolved?: boolean;
  reply?: string;
  seen?: PullThreadsView | undefined;
};

function laidOver(t: ReviewThreadView, steps: Step[]): ReviewThreadView {
  const mine = steps.filter((s) => s.thread === t.id);
  if (mine.length === 0) return t;
  const resolved = mine.reduce((r, s) => s.resolved ?? r, t.resolved);
  const sending = mine.flatMap((s, i) =>
    s.reply === undefined
      ? []
      : [
          {
            id: `sending:${t.id}:${i}`,
            author: null,
            body: s.reply,
            createdAt: null,
            suggestions: [],
          },
        ],
  );
  return { ...t, resolved, comments: [...t.comments, ...sending] };
}

/** The pull request's review threads, read once for the page, and the steps taken on them. */
export function usePullThreads(pull: Pull, onMoved?: () => void) {
  const query = new URLSearchParams({ ...pull, number: String(pull.number) });
  const read = useRead<PullThreadsView>(`/pulls/threads?${query}`);
  const { data, reload } = read;
  const toast = useToast();
  const [steps, setSteps] = useState<Step[]>([]);
  const [sendError, setSendError] = useState<unknown>(null);
  const shown = useRef(data);
  shown.current = data;
  // Steps the platform took are in every read after the one they were taken at.
  useEffect(() => {
    setSteps((all) => all.filter((s) => s.seen === undefined || s.seen === data));
  }, [data]);

  const take = async (step: Step, path: string, body: object) => {
    setSteps((all) => [...all, step]);
    setSendError(null);
    let outcome: PullActionOutcome | null = null;
    try {
      outcome = (await postThreads(path, { ...pull, thread: step.thread, ...body })).outcome;
    } catch (e) {
      setSendError(e);
    }
    if (outcome !== "done") {
      setSteps((all) => all.filter((s) => s !== step));
      if (outcome) toast(OUTCOME[outcome], "error");
      return false;
    }
    setSteps((all) => all.map((s) => (s === step ? { ...s, seen: shown.current } : s)));
    reload();
    onMoved?.();
    return true;
  };

  const resolve = async (thread: string, to: boolean) => {
    if (await take({ thread, resolved: to }, "resolve-thread", { resolved: to })) {
      toast(to ? "Thread resolved" : "Thread reopened", "success", {
        label: "Undo",
        run: () => void resolve(thread, !to),
      });
    }
  };

  const threads = useMemo(() => {
    const live = steps.filter((s) => s.seen === undefined || s.seen === data);
    return data ? data.threads.map((t) => laidOver(t, live)) : [];
  }, [data, steps]);
  return {
    pull,
    read,
    threads,
    resolve,
    reply: (thread: string, body: string) =>
      take({ thread, reply: body }, "reply-thread", { body }),
    sendError,
  };
}

export type PullThreads = ReturnType<typeof usePullThreads>;

/**
 * The suggestions picked to commit: in the page's batch, with ocra's fixes,
 * where there is one; else here, where GitHub takes them from one file at a time.
 */
export function useSuggestionPicks(pull: Pull, threads: readonly ReviewThreadView[]) {
  const batch = useBatch();
  const [own, setOwn] = useState<string[]>([]);
  const fileOf = (id: string) =>
    threads.find((t) => t.comments.some((c) => c.suggestions.some((s) => s.id === id)))?.path;
  const picked = batch ? batch.picks.filter((p) => p.kind === "suggestion").map((p) => p.id) : own;
  const only = !batch && pull.platform === "github" && picked[0] ? fileOf(picked[0]) : undefined;
  const full = batch?.full ? "One commit takes no more changes." : null;
  return {
    batch,
    picked,
    clear: () => setOwn([]),
    toggle: (id: string) =>
      batch
        ? batch.toggle({ kind: "suggestion", id, label: `Suggestion on ${fileOf(id) ?? "a file"}` })
        : setOwn(own.includes(id) ? own.filter((p) => p !== id) : [...own, id]),
    blocked: (t: ReviewThreadView) =>
      only !== undefined && t.path !== only
        ? "On GitHub, suggestions committed together must be in one file."
        : full,
  };
}
