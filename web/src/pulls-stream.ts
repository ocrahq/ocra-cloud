import { useEffect, useState } from "react";
import type { PullsChangedEvent } from "../../src/shared/index.js";

const STREAM = "/api/platforms/pulls/changed/stream";
/** A burst of webhooks (a push's checks) is read as one change. */
const SETTLE_MS = 1_000;

/** What the server said changed since the last call; undefined after a (re)open, when what came between is unknown. */
export type PullsHeard = (events: PullsChangedEvent[] | undefined) => void;

function eventsOf(message: unknown): PullsChangedEvent[] {
  const data = (message as { data?: unknown } | undefined)?.data;
  if (typeof data !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(data);
    return Array.isArray(parsed) ? (parsed as PullsChangedEvent[]) : [];
  } catch {
    return [];
  }
}

/**
 * The account's stream of pull request changes while the tab is in view:
 * whether it is open, and `heard` on each (re)open and once per burst of
 * changes, with the burst's events.
 */
export function usePullsStream(heard: { current: PullsHeard }): boolean {
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    let source: EventSource | null = null;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let burst: PullsChangedEvent[] = [];
    const open = () => {
      if (source) return;
      source = new EventSource(STREAM);
      source.addEventListener("ready", () => {
        setLive(true);
        heard.current(undefined);
      });
      source.addEventListener("pulls", (message) => {
        burst.push(...eventsOf(message));
        clearTimeout(settle);
        settle = setTimeout(() => {
          const events = burst;
          burst = [];
          heard.current(events);
        }, SETTLE_MS);
      });
      // A stream ended or lost reconnects by itself; a refused one stays closed.
      source.addEventListener("error", () => setLive(false));
    };
    const shut = () => {
      source?.close();
      source = null;
      clearTimeout(settle);
      burst = [];
      setLive(false);
    };
    const shown = () => (document.visibilityState === "visible" ? open() : shut());
    shown();
    document.addEventListener("visibilitychange", shown);
    return () => {
      document.removeEventListener("visibilitychange", shown);
      shut();
    };
  }, [heard]);
  return live;
}
