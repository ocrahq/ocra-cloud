import { type Context, Hono } from "hono";
import { z } from "zod";
import { apiError } from "./http.js";
import type { PullGuideRequest } from "./pull-guide-service.js";
import { byKind, reach } from "./pull-reach.js";
import { pullRef, sha } from "./pull-ref.js";
import { perMinute } from "./rate.js";
import { requireSession } from "./session.js";
import type {
  PullDiffRange,
  PullHighlight,
  PullHighlightsView,
  PullTourStop,
  PullTourView,
} from "./shared/index.js";
import type { AppEnv } from "./types.js";

export const pullGuidesRoute = new Hono<AppEnv>();

const guideQuery = z.object({ ...pullRef, head: sha });

const rangeDto = (r: PullDiffRange) =>
  ({ path: r.path, side: r.side, start: r.start, end: r.end }) satisfies PullDiffRange;
const stopDto = (s: PullTourStop) =>
  ({ title: s.title, text: s.text, ranges: s.ranges.map(rangeDto) }) satisfies PullTourStop;
const highlightDto = (h: PullHighlight) =>
  ({ range: rangeDto(h.range), reason: h.reason }) satisfies PullHighlight;

const unavailable = (c: Context<AppEnv>) => apiError(c, "not_found", { available: false });

async function requestOf(c: Context<AppEnv>) {
  const ref = guideQuery.safeParse(c.req.query());
  if (!ref.success) return { refusal: apiError(c, "not_found") } as const;
  const guides = c.var.pullGuides;
  if (!guides) return { refusal: unavailable(c) } as const;
  const reached = await reach(c, byKind(ref.data));
  if ("refusal" in reached) return { refusal: reached.refusal } as const;
  const { repo, number, head } = ref.data;
  const { platform, token } = reached;
  const request = { data: c.var.data, platform, token, repo, number, head };
  return { guides, request } as const;
}

const pullOf = (r: PullGuideRequest) => ({
  platform: r.platform.kind,
  repo: r.repo,
  number: r.number,
  head: r.head,
});

pullGuidesRoute.get("/tour", requireSession(["web"]), perMinute("platform"), async (c) => {
  const asked = await requestOf(c);
  if ("refusal" in asked) return asked.refusal;
  const tour = await asked.guides.tour(asked.request);
  if (!tour) return unavailable(c);
  return c.json({
    ...pullOf(asked.request),
    model: tour.model,
    stops: tour.stops.map(stopDto),
  } satisfies PullTourView);
});

pullGuidesRoute.get("/highlights", requireSession(["web"]), perMinute("platform"), async (c) => {
  const asked = await requestOf(c);
  if ("refusal" in asked) return asked.refusal;
  const found = await asked.guides.highlights(asked.request);
  if (!found) return unavailable(c);
  return c.json({
    ...pullOf(asked.request),
    model: found.model,
    highlights: found.highlights.map(highlightDto),
  } satisfies PullHighlightsView);
});
