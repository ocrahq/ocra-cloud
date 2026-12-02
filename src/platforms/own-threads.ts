import { findingStarting, type PullThreads } from "./threads.js";

// ocra's own review threads, resolved as the bot that wrote them. GitHub
// reads viewerCanResolve false for an App's token even on its own threads,
// so the platform's answer to the resolve itself is what counts.

/** Threads one call resolves at most; a second call resolves the rest. */
const MAX_RESOLVED = 20;

/**
 * Resolves the open threads ocra's comments start, of only these findings
 * when given: how many were open and how many it resolved, or null when
 * the threads could not be read.
 */
export async function resolveOcraThreads(
  threads: PullThreads,
  token: string,
  fullName: string,
  number: number,
  only?: ReadonlySet<string>,
): Promise<{ open: number; resolved: number } | null> {
  const listing = await threads.list(token, fullName, number);
  if (!listing) return null;
  const open = listing.threads.filter((t) => {
    const finding = findingStarting(t.comments[0]?.body ?? "");
    return !t.resolved && finding !== undefined && (!only || only.has(finding));
  });
  let resolved = 0;
  for (const thread of open.slice(0, MAX_RESOLVED)) {
    const done = await threads.resolve(token, fullName, number, thread.id, true);
    if (done?.outcome === "done") resolved++;
  }
  return { open: open.length, resolved };
}
