import { z } from "zod";
import type { BuildSummary } from "../db/graphs.js";

export const pullNumber = z.coerce
  .number()
  .int()
  .min(1)
  .max(2 ** 31 - 1);

/** The newest build, when it is not the graph answered from. */
export function buildView(latest: BuildSummary | undefined, shown: string | undefined) {
  if (!latest || (latest.state === "done" && latest.commit === shown)) return null;
  return { state: latest.state, commit: latest.commit, error: latest.error };
}
