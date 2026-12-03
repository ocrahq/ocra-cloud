import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  SHIP_LEVELS,
  type ShipCustom,
  type ShipLevel,
  type ShipMine,
} from "../../../src/shared/index.js";
import { Row } from "../form.js";
import { Link } from "../router.js";
import { ShipInEffect } from "../ship/in-effect.js";
import { LEVEL } from "../ship/levels.js";
import { ShipMark } from "../ship/mark.js";
import { openShipSetup, type ShipPatch, saveShip, useShip } from "../ship/state.js";
import { useModeSwitch } from "../ship/switch.js";
import { ActionError, Loading, PageHead, Seg, useAction } from "../ui.js";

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
            <h2 className="card-title m-0">
              {ship
                ? "Ship mode is on"
                : settings.setUp
                  ? "Ship mode is off"
                  : "Ship mode is not set up"}
            </h2>
            <span className="subtle small">
              {settings.setUp
                ? "Switch any time with the ocra eyes, top left."
                : "Three steps: what it does, how far ocra goes, and your repositories."}
            </span>
          </div>
          {ship ? (
            <Button type="button" variant="outline" size="sm" onClick={() => switchTo("classic")}>
              Go back to Classic
            </Button>
          ) : settings.setUp ? (
            <Button type="button" size="sm" onClick={() => switchTo("ship")}>
              Switch to Ship mode
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={openShipSetup}>
              Set up Ship mode
            </Button>
          )}
        </div>
        {settings.setUp && <ShipInEffect settings={settings} on={ship} />}
        <div className="card-foot">
          <span className="grow">ocra never approves a pull request.</span>
          {settings.setUp && (
            <Button type="button" variant="outline" size="sm" onClick={openShipSetup}>
              Run setup again
            </Button>
          )}
        </div>
      </section>

      <section className="card section" aria-labelledby="ship-mine">
        <div className="card-head">
          <h2 id="ship-mine">Your pull requests</h2>
          <span className="subtle small">
            What ocra does on the pull requests you open, in repositories where it may fix. A
            repository at Review only stays there, whatever you choose.
          </span>
        </div>
        <div className="card-pad stack-tight ship-mine">
          <div className="ship-seg">
            <Seg
              label="What ocra does on your pull requests"
              value={settings.mine}
              options={MINE}
              onChange={(v) => save.run({ mine: v })}
            />
          </div>
          {settings.mine !== "custom" && <span className="subtle small">{mine?.says}</span>}
        </div>
        {settings.mine === "custom" &&
          CUSTOM.map((c) => (
            <Row key={c.key} label={c.name} desc={c.says}>
              <Switch
                aria-label={c.name}
                checked={settings.custom[c.key]}
                onCheckedChange={(on) => save.run({ custom: { [c.key]: on } })}
              />
            </Row>
          ))}
        <Row
          label="Merge my pull requests when ready"
          desc="Where a repository turned on Merge when ready, ocra sets a pull request it is done with to merge as you, once checks and required reviews pass. A push disarms it."
        >
          <Switch
            aria-label="Merge my pull requests when ready"
            checked={settings.mergeMine}
            onCheckedChange={(on) => save.run({ mergeMine: on })}
          />
        </Row>
      </section>

      {save.error !== null && <ActionError what="change Ship mode" error={save.error} />}

      <RepoLevels newRepos={settings.newRepos} setNewRepos={(v) => save.run({ newRepos: v })} />
    </>
  );
}

/** The level a repository starts at, and where to change each one's. */
function RepoLevels(props: { newRepos: ShipLevel; setNewRepos: (l: ShipLevel) => void }) {
  return (
    <section className="card section" aria-labelledby="ship-repos">
      <div className="card-head">
        <h2 id="ship-repos">Repositories</h2>
        <span className="subtle small">Each repository has its own level.</span>
        <Button variant="outline" size="sm" render={<Link to="/auto-review" />}>
          Change levels
        </Button>
      </div>
      <Row label="Level for new repositories" desc={LEVEL[props.newRepos].says}>
        <Seg
          label="Level for new repositories"
          value={props.newRepos}
          options={SHIP_LEVELS.map((l) => ({ value: l, label: LEVEL[l].name }))}
          onChange={props.setNewRepos}
        />
      </Row>
    </section>
  );
}
