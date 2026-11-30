import type { Row } from "../db/scoped.js";
import {
  DEFAULT_PULL_VIEWS,
  matchesPullFilters,
  type PullItem,
  type PullSection,
  type PullView,
} from "../shared/index.js";
import type { AppEnv } from "../types.js";

export const MAX_VIEWS = 20;

/** The account's visible views, or the defaults while it has none, each holding the listed pulls it matches. */
export async function sectionsOf(
  data: AppEnv["Variables"]["data"],
  platforms: readonly { host: string; pulls: readonly PullItem[] }[],
  now: number,
): Promise<PullSection[]> {
  const stored = await viewsOf(data);
  const views: PullView[] =
    stored.length > 0
      ? stored.filter((v) => !v.hidden).map(viewDto)
      : DEFAULT_PULL_VIEWS.map((d, position) => ({
          id: `default:${position}`,
          ...d,
          position,
          hidden: false,
        }));
  const pulls = platforms.flatMap(({ host, pulls }) => pulls.map((p) => ({ ...p, host })));
  return views.map((view) => ({
    view,
    pulls: pulls
      .filter((p) => matchesPullFilters(p, view.filters, now))
      .map((p) => ({ host: p.host, id: p.id })),
  }));
}

export const viewDto = (r: Row<"pullViews">) =>
  ({
    id: r.id,
    name: r.name,
    filters: r.filters,
    position: r.position,
    hidden: r.hidden,
  }) satisfies PullView;

const byPosition = (a: Row<"pullViews">, b: Row<"pullViews">) =>
  a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime();

/** The account's views in their order. */
export async function viewsOf(data: AppEnv["Variables"]["data"]): Promise<Row<"pullViews">[]> {
  return (await data.find("pullViews", {}, MAX_VIEWS)).sort(byPosition);
}
