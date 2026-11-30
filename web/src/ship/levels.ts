import type { AutoReviewRepoView, ShipLevel } from "../../../src/shared/index.js";

/** Each Ship level as the console names and explains it. */
export const LEVEL: Record<ShipLevel, { name: string; says: string }> = {
  review: {
    name: "Review only",
    says: "Reviews each pull request. You apply its suggested fixes.",
  },
  asked: {
    name: "Fix when asked",
    says: "Also commits fixes when someone comments @ocra-cloud fix, then stops.",
  },
  ship: {
    name: "Ship",
    says: "Fixes critical findings, warnings, failed checks and conflicts until it is ready to merge.",
  },
};

/** The Ship level that does what Classic does on the repository today. */
export const classicLevel = (r: AutoReviewRepoView): ShipLevel =>
  r.mend === "commit" ? "asked" : "review";
