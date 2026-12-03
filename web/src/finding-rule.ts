import type { FindingRule } from "../../src/shared/index.js";

/** How a finding's rule reads in its row and in the findings filter. */
export const ruleName = (r: NonNullable<FindingRule>) => `${r.kind} ${r.id}`;
