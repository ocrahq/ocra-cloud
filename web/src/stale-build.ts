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
