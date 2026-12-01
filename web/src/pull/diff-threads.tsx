import { createContext, type ReactNode, useContext } from "react";
import type { PullFindingView, ReviewThreadView } from "../../../src/shared/index.js";
import { anchorOf, type DiffLine } from "./diff.js";
import { readComment } from "./thread-body.js";
import { ThreadItem } from "./thread-item.js";
import { type PullThreads, useSuggestionPicks } from "./thread-steps.js";

// The open review threads on the lines they are about, under each line as on
// the platform, with the reply and resolve the panel above the diff offers.
// ocra's thread on a line where the diff already shows one of ocra's findings
// is left to the finding.

const ThreadsContext = createContext<PullThreads | null>(null);

export function ThreadsOnDiff(props: { threads: PullThreads; children: ReactNode }) {
  return <ThreadsContext.Provider value={props.threads}>{props.children}</ThreadsContext.Provider>;
}

/** The page's review threads and the steps on them; null outside a page that read them. */
export const usePageThreads = () => useContext(ThreadsContext);

const isOcra = (t: ReviewThreadView) =>
  Boolean(t.comments[0] && readComment(t.comments[0].body).head);

/** Whether a finding the diff shows is on the thread's line, on the head's side. */
const coveredBy = (t: ReviewThreadView, f: PullFindingView) =>
  t.side === "new" &&
  t.line !== null &&
  f.lineStart !== null &&
  f.lineStart <= t.line &&
  t.line <= (f.lineEnd ?? f.lineStart);

/** A file's open threads by the index of the drawn line each is on; one whose line is not drawn is left to the panel. */
export function threadsOnLines(
  lines: readonly DiffLine[],
  path: string,
  threads: readonly ReviewThreadView[],
  findings: readonly PullFindingView[],
): Map<number, ReviewThreadView[]> {
  const at = new Map<string, number>();
  lines.forEach((l, i) => {
    const a = anchorOf(l);
    if (a) at.set(`${a.side}:${a.line}`, i);
  });
  const placed = new Map<number, ReviewThreadView[]>();
  for (const t of threads) {
    if (t.path !== path || t.resolved || t.outdated || t.line === null) continue;
    if (isOcra(t) && findings.some((f) => f.file === path && coveredBy(t, f))) continue;
    const i = at.get(`${t.side}:${t.line}`);
    if (i !== undefined) placed.set(i, [...(placed.get(i) ?? []), t]);
  }
  return placed;
}

export function DiffThread(props: { thread: ReviewThreadView; page: PullThreads }) {
  const { thread: t, page } = props;
  const picks = useSuggestionPicks(page.pull, page.threads);
  return (
    <ul className="thread-list diff-thread">
      <ThreadItem
        t={t}
        picked={picks.picked}
        blocked={picks.blocked(t)}
        toggle={picks.toggle}
        reply={(body) => page.reply(t.id, body)}
        resolve={() => void page.resolve(t.id, !t.resolved)}
      />
    </ul>
  );
}
