import { useEffect, useRef } from "react";

// What a pull request's page reads as it opens, so a navigation starts them
// together instead of in two waves behind the page's code and its files.
// The files come first: a hover starts only them.
const FIRST = ["files", "since", "queue", "description-draft"] as const;
const BOXES = [
  "stack",
  "checks",
  "ci",
  "threads",
  "labels",
  "people",
  "reviewers",
  "readiness",
  "versions",
  "merge-when-ready",
] as const;

export function pullReads(ref: { platform: string; repo: string; number: string }): string[] {
  const query = new URLSearchParams(ref).toString();
  return [...FIRST, ...BOXES].map((read) => `/pulls/${read}?${query}`);
}

/** Calls `reload` when a defined `value` changes within the same `scope`. */
export function useReloadOn(value: unknown, reload: () => void, scope?: string): void {
  const seen = useRef({ scope, value });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { scope, value };
    if (prev.scope !== scope) return;
    if (prev.value !== undefined && value !== undefined && prev.value !== value) reload();
  }, [scope, value, reload]);
}
