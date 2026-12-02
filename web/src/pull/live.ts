import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type PullsHeard, usePullsStream } from "../pulls-stream.js";

/**
 * Has the open pull request read again when the server says it changed: a
 * push (a Ship round's commit), a review, a comment, its checks or its
 * merge, and once on coming back to a tab that was hidden, whose stream was
 * shut meanwhile. Events name the enrolled repository by an id the console
 * does not hold, so a change to the same number in another repository reads
 * this one again too. Returns the changes heard, for reads keyed on a count.
 */
export function usePullLive(number: number, ...reads: (() => void)[]): number {
  const [heard, setHeard] = useState(0);
  const missed = useRef(false);
  const latest = useRef<PullsHeard>(() => {});
  useLayoutEffect(() => {
    latest.current = (events) => {
      const ours = events ? events.some((e) => e.number === number) : missed.current;
      missed.current = false;
      if (!ours) return;
      setHeard((n) => n + 1);
      for (const read of reads) read();
    };
  });
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") missed.current = true;
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
  usePullsStream(latest);
  return heard;
}
