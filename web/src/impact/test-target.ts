import { useCallback, useEffect, useRef } from "react";

const PREFIX = "#test-";

// The fragment is one-based and carries no repository or test path.
export function testPath(reviewId: string, index?: number): string {
  const path = `/reviews/${encodeURIComponent(reviewId)}`;
  return index !== undefined && Number.isSafeInteger(index) && index >= 0
    ? `${path}${PREFIX}${index + 1}`
    : path;
}

function requested(reviewId: string) {
  if (!location.hash.startsWith(PREFIX)) return;
  const position = Number(location.hash.slice(PREFIX.length));
  if (!Number.isSafeInteger(position) || position < 1) return;
  if (location.pathname + location.hash === testPath(reviewId, position - 1)) return position - 1;
}

// Remember intent from the start of the review read. Both the review and its
// plan can be slow. Never pull someone back after they start doing something else.
export function useTestTarget(reviewId: string) {
  const pending = useRef<{ index: number; controller: AbortController } | null>(null);
  useEffect(() => {
    const index = requested(reviewId);
    if (index === undefined || document.activeElement !== document.body) return;
    const controller = new AbortController();
    pending.current = { index, controller };
    const cancel = () => controller.abort();
    for (const event of ["focusin", "pointerdown", "keydown", "wheel", "touchstart"]) {
      window.addEventListener(event, cancel, {
        signal: controller.signal,
        capture: true,
        passive: true,
      });
    }
    return cancel;
  }, [reviewId]);
  return useCallback(() => {
    const target = pending.current;
    if (!target || target.controller.signal.aborted) return;
    target.controller.abort();
    if (document.activeElement === document.body && requested(reviewId) === target.index)
      return target.index;
  }, [reviewId]);
}
