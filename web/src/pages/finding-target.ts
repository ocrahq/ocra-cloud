import { useEffect } from "react";
import { decodeSegment } from "../router.js";

const PREFIX = "#finding-";

/** The address of one finding inside its review: the review's page, scrolled to that finding. */
export const findingPath = (review: string, finding: string): string =>
  `/reviews/${encodeURIComponent(review)}${PREFIX}${encodeURIComponent(finding)}`;

export const findingAnchor = (finding: string): string => `finding-${finding}`;

/**
 * Once the review's findings are on the page, brings the one the address
 * names into view, gives it the keyboard focus and marks it for a moment.
 */
export function useFindingTarget(ready: boolean): void {
  useEffect(() => {
    if (!ready || !location.hash.startsWith(PREFIX)) return;
    const id = decodeSegment(location.hash.slice(PREFIX.length));
    if (!id) return;
    const row = document.getElementById(findingAnchor(id));
    if (!row) return;
    row.scrollIntoView({ block: "start" });
    row.querySelector<HTMLElement>(".finding-title")?.focus({ preventScroll: true });
    row.classList.add("is-target");
    const done = () => row.classList.remove("is-target");
    row.addEventListener("animationend", done, { once: true });
    return () => row.removeEventListener("animationend", done);
  }, [ready]);
}
