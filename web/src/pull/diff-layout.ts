import { useRef, useSyncExternalStore } from "react";
import { stored, useStored } from "../stored.js";
import type { DiffLayout } from "./diff-rows.js";

// How this browser draws diffs, kept between visits. A phone has no room for
// two columns of code, so below this width every diff is unified.

const layoutKept = stored("ocra-diff-layout");
const wrapKept = stored("ocra-diff-wrap");
const whitespaceKept = stored("ocra-diff-whitespace");
const NARROW = "(max-width: 760px)";

function useNarrow(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(NARROW);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(NARROW).matches,
  );
}

/** The layout picked, the one drawn (unified on a phone), and a way to pick. */
export function useDiffLayout() {
  const [picked, pick] = useStored<DiffLayout>(
    layoutKept,
    (raw) => (raw === "split" ? "split" : "unified"),
    (layout) => layout,
  );
  const narrow = useNarrow();
  return { picked, drawn: narrow ? ("unified" as const) : picked, narrow, pick };
}

/** Whether long lines wrap (the default) or run on, the diff scrolling sideways; a phone always wraps. */
export function useDiffWrap(narrow: boolean) {
  const [picked, pick] = useStored(
    wrapKept,
    (raw) => raw !== "off",
    (wrap) => (wrap ? "on" : "off"),
  );
  return { picked, drawn: narrow || picked, pick };
}

/** Whether diffs leave out changes of whitespace alone; they show them unless told otherwise. */
export function useDiffWhitespace() {
  const [hidden, pick] = useStored(
    whitespaceKept,
    (raw) => raw === "hide",
    (hide) => (hide ? "hide" : "show"),
  );
  return { hidden, pick };
}

/** The last value `scope` had, so a diff asked for again another way stays drawn until the new one is in. */
export function useHeld<T>(value: T | undefined, scope: string): T | undefined {
  const held = useRef<{ scope: string; value: T } | null>(null);
  if (value !== undefined) held.current = { scope, value };
  return value ?? (held.current?.scope === scope ? held.current.value : undefined);
}
