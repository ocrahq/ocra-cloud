import { useCallback, useMemo, useRef, useState } from "react";
import {
  MAX_SEEN_BULK,
  type PullItem,
  type PullSeenBulkRequest,
  type PullUnreadReason,
} from "../../../src/shared/index.js";
import { api } from "../api.js";
import type { InboxAnswer, Row } from "./sections.js";

export const UNREAD_REASON: Record<PullUnreadReason, string> = {
  new: "New to you",
  marked: "Marked unread",
  commits: "New commits",
  merged: "Merged",
  ocra_review: "New ocra review",
  replies: "Replies waiting for you",
  activity: "New activity",
};

const keyOf = (r: Pick<Row, "host" | "id">) => `${r.host}:${r.id}`;

type Mark = { row: Row; read: boolean };
type Marks = ReadonlyMap<string, Mark>;

function editPulls(
  answer: InboxAnswer,
  edit: (key: string, pull: PullItem) => PullItem,
): InboxAnswer {
  return {
    ...answer,
    platforms: answer.platforms.map((p) => ({
      ...p,
      pulls: p.pulls.map((pull) => edit(keyOf({ host: p.host, id: pull.id }), pull)),
    })),
  };
}

const sameRevision = (a: PullItem, b: PullItem) => a.updatedAt === b.updatedAt && a.head === b.head;

function marked(answer: InboxAnswer, marks: Marks): InboxAnswer {
  if (marks.size === 0) return answer;
  return editPulls(answer, (key, pull) => {
    const mark = marks.get(key);
    if (!mark) return pull;
    if (!mark.read) return { ...pull, unread: true, unreadReason: "marked" };
    if (!sameRevision(pull, mark.row)) return pull;
    const { unreadReason: _, ...rest } = pull;
    return { ...rest, unread: false, repliesWaiting: 0 };
  });
}

function request(rows: Row[], read: boolean): PullSeenBulkRequest {
  return read
    ? {
        read,
        pulls: rows.map(({ platform, repo, number, updatedAt, head }) => ({
          platform,
          repo,
          number,
          updatedAt,
          head,
        })),
      }
    : { read, pulls: rows.map(({ platform, repo, number }) => ({ platform, repo, number })) };
}

function reconcile(answer: InboxAnswer, listed: InboxAnswer, marks: Marks): InboxAnswer {
  const fresh = new Map<string, PullItem>();
  for (const { host, pulls } of listed.platforms) {
    for (const pull of pulls) {
      const key = keyOf({ host, id: pull.id });
      if (marks.has(key)) fresh.set(key, pull);
    }
  }
  return editPulls(answer, (key, pull) => {
    const row = fresh.get(key);
    if (!row) return pull;
    if (!sameRevision(row, pull)) {
      const mark = marks.get(key);
      return mark && sameRevision(mark.row, pull) ? row : pull;
    }
    const { unreadReason: _, ...rest } = pull;
    return {
      ...rest,
      unread: row.unread,
      repliesWaiting: row.repliesWaiting,
      ...(row.unreadReason && { unreadReason: row.unreadReason }),
    };
  });
}

type Change = (edit: (data: InboxAnswer) => InboxAnswer) => void;
type Lane = { tail?: Promise<void>; opened: number };

/** Displays pending marks separately from cached server state. Only overlapping writes wait. */
export function useUnreadMarks(
  cached: InboxAnswer | undefined,
  change: Change,
  readInbox: () => Promise<InboxAnswer>,
) {
  const [failed, setFailed] = useState<unknown>(null);
  const [pending, setPending] = useState<Marks>(() => new Map());
  const lanes = useRef(new Map<string, Lane>());
  const data = useMemo(() => cached && marked(cached, pending), [cached, pending]);
  const mark = useCallback(
    (rows: Row[], read: boolean) => {
      const changing = new Map(
        rows.filter((r) => r.unread === read).map((row) => [keyOf(row), { row, read }]),
      );
      if (changing.size === 0) return;
      setFailed(null);
      setPending((before) => new Map([...before, ...changing]));
      const entries = [...changing];
      for (let i = 0; i < entries.length; i += MAX_SEEN_BULK) {
        const batch = entries.slice(i, i + MAX_SEEN_BULK);
        const held = batch.map(([key, value]) => {
          const lane: Lane = lanes.current.get(key) ?? { opened: 0 };
          lanes.current.set(key, lane);
          return { key, value, lane, opened: lane.opened };
        });
        const done: Promise<void> = Promise.all(held.map(({ lane }) => lane.tail)).then(
          async () => {
            try {
              const active = held.filter(({ lane, opened }) => lane.opened === opened);
              if (active.length === 0) return;
              const body = request(
                active.map(({ value }) => value.row),
                read,
              );
              const { changed } = await api<{ changed: number }>("/pulls/seen/bulk", {
                method: "POST",
                body: JSON.stringify(body),
              });
              // A count alone cannot tell which rows an older read mark skipped.
              const listed = changed !== active.length ? await readInbox() : null;
              const confirmed = new Map(
                active
                  .filter(({ lane, opened }) => lane.opened === opened)
                  .map(({ key, value }) => [key, value]),
              );
              if (confirmed.size > 0) {
                change((answer) =>
                  listed ? reconcile(answer, listed, confirmed) : marked(answer, confirmed),
                );
              }
            } catch (e) {
              setFailed(e);
            } finally {
              for (const { key, lane } of held) {
                if (lane.tail === done) lanes.current.delete(key);
              }
              setPending((before) => {
                const next = new Map(before);
                for (const [key, value] of batch) {
                  if (next.get(key) === value) next.delete(key);
                }
                return next;
              });
            }
          },
        );
        for (const { lane } of held) lane.tail = done;
      }
    },
    [change, readInbox],
  );
  /** The pull request's page marks it read itself; the list only stops showing the dot. */
  const opened = useCallback(
    (row: Row) => {
      if (!row.unread) return;
      const key = keyOf(row);
      const lane = lanes.current.get(key);
      if (lane) lane.opened++;
      setPending((before) => {
        const next = new Map(before);
        next.delete(key);
        return next;
      });
      change((answer) => marked(answer, new Map([[key, { row, read: true }]])));
    },
    [change],
  );
  return { data, mark, opened, failed };
}
