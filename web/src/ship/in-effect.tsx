import {
  type AutoReviewRepoView,
  SHIP_LEVELS,
  type ShipCustom,
  type ShipSettingsView,
} from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { LEVEL } from "./levels.js";

type Repos = { repos: AutoReviewRepoView[] };

/** What ocra fixes on the account's own pull requests, as one sentence. */
function mineEffect(s: Pick<ShipSettingsView, "mine" | "custom">): string {
  switch (s.mine) {
    case "repository":
      return "Follows each repository's level";
    case "asked":
      return "Fixes only when you comment @ocra-cloud fix";
    case "ship":
      return "Fixes findings, failed checks and conflicts until ready to merge";
    case "off":
      return "Reviews only, you apply the fixes";
    case "custom":
      return customEffect(s.custom);
  }
}

function customEffect(c: ShipCustom): string {
  const what = [
    c.findings && "critical findings and warnings",
    c.checks && "failed checks and conflicts",
  ].filter(Boolean);
  if (what.length === 0) return "Fixes only when you comment @ocra-cloud fix";
  const sentence = `Fixes ${what.join(", ")}`;
  return c.drafts ? `${sentence}, drafts included` : sentence;
}

/** How many repositories sit at each level, the empty levels left out. */
function levelsLine(repos: AutoReviewRepoView[]): string {
  const parts = SHIP_LEVELS.map(
    (l) => [repos.filter((r) => r.ship.level === l).length, LEVEL[l].name] as const,
  )
    .filter(([n]) => n > 0)
    .map(([n, name]) => `${n} at ${name}`);
  return parts.length === 0 ? "None yet" : parts.join(" · ");
}

/** Ship mode's effect in one place: what ocra does now, read before the controls that change it. */
export function ShipInEffect(props: { settings: ShipSettingsView; on: boolean }) {
  const { settings } = props;
  const { data, error } = useRead<Repos>("/auto-review/repos");
  return (
    <div className="card-pad ship-effect">
      <h3 className="quiet-label m-0">{props.on ? "In effect now" : "When Ship mode is on"}</h3>
      <dl className="kv m-0">
        <dt>Your pull requests</dt>
        <dd>{mineEffect(settings)}</dd>
        <dt>Merging</dt>
        <dd>
          {settings.mergeMine
            ? "Merges yours as you once checks and reviews pass, where a repository allows it"
            : "You merge your pull requests"}
        </dd>
        <dt>Repositories</dt>
        <dd>{data ? levelsLine(data.repos) : error ? "Could not load them" : "…"}</dd>
        <dt>New repositories</dt>
        <dd>Start at {LEVEL[settings.newRepos].name}</dd>
      </dl>
    </div>
  );
}
