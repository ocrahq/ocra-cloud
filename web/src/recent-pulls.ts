import { storedJson } from "./stored.js";

// The pull requests opened last in this browser, newest first, for the
// command menu to offer before anything is typed. Only paths and titles the
// console already showed are kept.

const kept = storedJson("ocra.recent-pulls");
const KEEP = 5;

export type RecentPull = { to: string; title: string; ref: string };

export function recentPulls(): RecentPull[] {
  const list = kept.read();
  return Array.isArray(list)
    ? list.filter(
        (p): p is RecentPull =>
          typeof p?.to === "string" &&
          p.to.startsWith("/pull/") &&
          typeof p.title === "string" &&
          typeof p.ref === "string",
      )
    : [];
}

export function rememberPull(pull: RecentPull): void {
  kept.write([pull, ...recentPulls().filter((p) => p.to !== pull.to)].slice(0, KEEP));
}

export function forgetRecentPulls(): void {
  kept.forget();
}
