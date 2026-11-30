import { z } from "zod";
import { changeCounts, ignoreWhitespace } from "../diff-whitespace.js";
import type { PatchedFile } from "../platforms/changes.js";
import type { PullFileView } from "../shared/index.js";

/** `whitespace=ignore` leaves out changes of whitespace alone, as `git diff -w`. */
export const whitespace = { whitespace: z.literal("ignore").optional() };

/**
 * A file's diff and its +/− counts as asked: with whitespace-only changes left
 * out when the query says so, counted from what is left.
 */
export type Changes = Pick<PatchedFile, "additions" | "deletions" | "patch">;

export function changesAsAsked(f: Changes, ws: "ignore" | undefined): Changes {
  if (f.patch === null || ws !== "ignore")
    return { additions: f.additions, deletions: f.deletions, patch: f.patch };
  const patch = ignoreWhitespace(f.patch);
  return { ...changeCounts(patch), patch };
}

/** A compared file in the page's shape; whether it is viewed, the full page's files say. */
export const fileView = (f: PatchedFile, ws?: "ignore"): PullFileView => ({
  path: f.path,
  oldPath: f.oldPath,
  status: f.status,
  ...changesAsAsked(f, ws),
  viewed: null,
});
