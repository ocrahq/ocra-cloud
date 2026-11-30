import type { Row } from "./db/scoped.js";

export type FixColumn = "fixStartLine" | "fixEndLine" | "fixReplacement";

/** The finding's fix, which the pull request page can commit; null without one. */
export function fixOf(f: Pick<Row<"findings">, FixColumn>) {
  if (f.fixStartLine === null || f.fixEndLine === null || f.fixReplacement === null) return null;
  return { startLine: f.fixStartLine, endLine: f.fixEndLine, replacement: f.fixReplacement };
}
