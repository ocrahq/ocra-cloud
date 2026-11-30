import type { Scoped } from "../db/scoped.js";
import type { CodePlatform } from "../platforms/platform.js";
import type { PullHighlight, PullTourStop } from "../shared/index.js";

// A pull request's tour and highlights at one head. Nothing writes them yet:
// a host that has a generator (Host.pullGuides) answers with what it makes,
// any other answers not_found with `available: false`, so the page can tell
// "not built" from "no such pull request".

export type PullGuideRequest = {
  data: Scoped;
  platform: CodePlatform;
  token: string;
  repo: string;
  number: number;
  head: string;
};

type Guide = { model: string | null };

/** Where a generator plugs in; null when it has none for the pull request at that head. */
export type PullGuides = {
  tour(request: PullGuideRequest): Promise<(Guide & { stops: PullTourStop[] }) | null>;
  highlights(request: PullGuideRequest): Promise<(Guide & { highlights: PullHighlight[] }) | null>;
};
