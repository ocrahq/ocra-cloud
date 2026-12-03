import { storedForTab } from "./stored.js";

// A deploy replaces the lazy chunks an open tab still names, and the next
// page it opens fails to load. Loading the new build once fixes that; a
// second failure soon after is a real outage, left to the error page.

const KEY = "ocra:stale-build-reload";
const WINDOW_MS = 10_000;

/** Reloads into the current build unless this tab just did; says whether it reloads. */
export function reloadForNewBuild(target: Window = window): boolean {
  const reloaded = storedForTab(KEY, target);
  if (Date.now() - Number(reloaded.read() ?? 0) < WINDOW_MS) return false;
  reloaded.write(String(Date.now()));
  target.location.reload();
  return true;
}

/** How each browser says a module or stylesheet a chunk needs could not be fetched. */
const CHUNK_GONE = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
];

/** Whether an error is a chunk of the build this tab runs that is no longer there. */
export function isChunkGone(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return CHUNK_GONE.some((p) => p.test(message));
}

/** Loads the new build when a chunk code asked for ahead of time is gone, rather than failing what needs it. */
export function reloadOnMissingChunks(target: Window = window): void {
  target.addEventListener("vite:preloadError", (e) => {
    if (reloadForNewBuild(target)) e.preventDefault();
  });
}
