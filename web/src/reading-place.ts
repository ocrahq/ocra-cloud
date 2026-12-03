import { useCallback, useLayoutEffect, useRef, useState } from "react";

type Place = { at: Element; top: number };

/** The line the user reads a third of the way down the window, and where it is now. */
function readingPlace(): Place | null {
  const main = document.querySelector("main.content");
  if (!main) return null;
  const box = main.getBoundingClientRect();
  const y = window.innerHeight / 3;
  // A line, not a column that holds it: a column's top stays while its lines rewrap.
  for (const x of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const at = document.elementFromPoint(box.left + box.width * x, y);
    if (!at || at === main || !main.contains(at)) continue;
    const { top, height } = at.getBoundingClientRect();
    if (height < window.innerHeight / 4) return { at, top };
  }
  return null;
}

/**
 * State whose change reflows the page (a panel docking beside it): the line the
 * user was reading stays where it was on the screen.
 */
export function useReadingPlace<T>(initial: T): [T, (value: T) => void] {
  const [value, set] = useState(initial);
  const held = useRef<Place | null>(null);
  useLayoutEffect(() => {
    const place = held.current;
    if (!place) return;
    held.current = null;
    if (!place.at.isConnected) return;
    const moved = place.at.getBoundingClientRect().top - place.top;
    if (Math.abs(moved) >= 1) window.scrollBy(0, moved);
  });
  const change = useCallback((next: T) => {
    held.current = readingPlace();
    set(next);
  }, []);
  return [value, change];
}
