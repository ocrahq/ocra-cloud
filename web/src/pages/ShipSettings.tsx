import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  type AutoReviewRepoView,
  SHIP_LEVELS,
  type ShipCustom,
  type ShipLevel,
  type ShipMine,
} from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { Link } from "../router.js";
import { LEVEL } from "../ship/levels.js";
import { ShipMark } from "../ship/mark.js";
import { openShipSetup, type ShipPatch, saveShip, useShip } from "../ship/state.js";
import { useModeSwitch } from "../ship/switch.js";
import { ActionError, LoadError, Loading, PageHead, Seg, useAction } from "../ui.js";

// Settings, Ship mode: whether it is on, what ocra does on the account's own
// pull requests, the level a repository added from now on starts at, and
// where each repository's level is changed. The setup can run again.

const MINE: { value: ShipMine; label: string; says: string }[] = [
  {
    value: "repository",
    label: "Follow repository",
    says: "What each repository's level says.",
  },
  {
    value: "asked",
    label: "When I ask",
    says: "Commits fixes only when you comment @ocra-cloud fix.",
  },
  {
    value: "ship",
    label: "Ship",
    says: "Fixes critical findings, warnings, failed checks and conflicts until it is ready to merge.",
  },
  { value: "custom", label: "Customize", says: "Choose what ocra fixes without being asked." },
  { value: "off", label: "Off", says: "Reviews only. You apply its suggested fixes." },
];

const CUSTOM: { key: keyof ShipCustom; name: string; says: string }[] = [
  {
    key: "findings",
    name: "Critical findings and warnings",
    says: "Commits a fix, then reviews again.",
  },
  { key: "checks", name: "Failed checks and merge conflicts", says: "Never a force-push." },
  {
    key: "drafts",
    name: "Your draft pull requests",
    says: "Off: a draft waits until it is ready for review.",
  },
];

type Repos = { repos: AutoReviewRepoView[] };

export function ShipSettings() {
  const { settings, ship } = useShip(true);
  const switchTo = useModeSwitch();
  const save = useAction((patch: ShipPatch) => saveShip(patch));
  const head = (
    <PageHead
      title="Ship mode"
      sub="ocra takes pull requests to ready to merge: it fixes what its reviews find, failed checks and conflicts, as far as you let it."
    />
  );
  if (!settings) {
    return (
      <>
        {head}
        <Loading what="Ship mode" />
      </>
    );
  }
  const mine = MINE.find((m) => m.value === settings.mine) ?? MINE[0];
  return (
    <>
      {head}
      <section className="card ship-mode-card" aria-label="Ship mode">
        <div className="card-pad row-gap center wrap">
          {ship ? <ShipMark /> : null}
          <div className="grow stack-tight">
            <span className="strong">
              {ship
                ? "Ship mode is on"
                : settings.setUp
                  ? "Ship mode is off"
                  : "Ship mode is not set up"}
            </span>
            <span className="subtle small">
              {settings.setUp
                ? "Switch any time with the ocra eyes, top left."
                : "Three steps: what it does, how far ocra goes, and your repositories."}
            </span>
          </div>
          {ship ? (
            <Button type="button" variant="outline" onClick={() => switchTo("classic")}>
              Go back to Classic
            </Button>
          ) : settings.setUp ? (
            <Button type="button" onClick={() => switchTo("ship")}>
              Switch to Ship mode
            </Button>
          ) : (
            <Button type="button" onClick={openShipSetup}>
              Set up Ship mode
            </Button>
          )}
        </div>
      </section>

      <section className="card section" aria-labelledby="ship-mine">
        <div className="card-head">
          <h2 id="ship-mine">Your pull requests</h2>
          <span className="subtle small">
            What ocra does on the pull requests you open, in repositories where it may fix.
          </span>
        </div>
        <div className="card-pad stack">
          <div className="ship-seg">
            <Seg
              label="What ocra does on your pull requests"
              value={settings.mine}
              options={MINE}
              onChange={(v) => save.run({ mine: v })}
            />
          </div>
          {settings.mine === "custom" ? (
            <div className="stack ship-custom">
              {CUSTOM.map((c) => (
                <div key={c.key} className="ship-switch-row">
                  <Switch
                    aria-label={c.name}
                    checked={settings.custom[c.key]}
                    onCheckedChange={(on) => save.run({ custom: { [c.key]: on } })}
                  />
                  <span className="stack-tight">
                    <span>{c.name}</span>
                    <span className="subtle small">{c.says}</span>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="subtle small m-0">{mine?.says}</p>
          )}
          <p className="subtle small m-0">
            A repository at Review only stays there, whatever you choose.
          </p>
          <div className="ship-switch-row">
            <Switch
              aria-label="Merge my pull requests when ready"
              checked={settings.mergeMine}
              onCheckedChange={(on) => save.run({ mergeMine: on })}
            />
            <span className="stack-tight">
              <span>Merge my pull requests when ready</span>
              <span className="subtle small">
                Where a repository turned on Merge when ready, ocra sets a pull request it is done
                with to merge as you, once checks and required reviews pass. A push disarms it.
              </span>
            </span>
          </div>
        </div>
      </section>

      <section className="card section" aria-labelledby="ship-new">
        <div className="card-head">
          <h2 id="ship-new">Level for new repositories</h2>
          <span className="subtle small">The level a repository starts at once you add it.</span>
        </div>
        <div className="card-pad stack">
          <div className="ship-seg">
            <Seg
              label="Level for new repositories"
              value={settings.newRepos}
              options={SHIP_LEVELS.map((l) => ({ value: l, label: LEVEL[l].name }))}
              onChange={(v) => save.run({ newRepos: v })}
            />
          </div>
          <p className="subtle small m-0">{LEVEL[settings.newRepos].says}</p>
        </div>
      </section>

      <RepoLevels />

      {save.error !== null && <ActionError what="change Ship mode" error={save.error} />}

      <section className="card section" aria-label="Setup">
        <div className="card-pad row-gap center wrap">
          <span className="grow subtle small">
            ocra never approves a pull request. It merges one only where someone turned on Merge
            when ready, and then as its author.
          </span>
          {settings.setUp && (
            <Button type="button" variant="outline" onClick={openShipSetup}>
              Run setup again
            </Button>
          )}
        </div>
      </section>
    </>
  );
}

/** How many repositories sit at each level, and where to change one. */
function RepoLevels() {
  const { data, error, reload } = useRead<Repos>("/auto-review/repos");
  const count = (l: ShipLevel) => data?.repos.filter((r) => r.ship.level === l).length ?? 0;
  return (
    <section className="card section" aria-labelledby="ship-repos">
      <div className="card-head">
        <h2 id="ship-repos">Repositories</h2>
        <Link to="/auto-review" className="small">
          Open Repositories
        </Link>
      </div>
      {error && !data ? (
        <LoadError what="your repositories" error={error} retry={reload} inCard />
      ) : !data ? (
        <Loading what="repositories" inCard rows={1} />
      ) : data.repos.length === 0 ? (
        <p className="card-pad subtle small m-0">
          No repositories yet. Each one you add starts at the level above.
        </p>
      ) : (
        <div className="card-pad ship-level-counts">
          {SHIP_LEVELS.map((l) => (
            <div key={l} className="stack-tight">
              <span className="subtle small">{LEVEL[l].name}</span>
              <span className="ship-level-count">{count(l)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
