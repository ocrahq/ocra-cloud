import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  type AutoReviewRepoView,
  MAX_SHIP_INSTRUCTIONS,
  MAX_SHIP_ROUNDS,
  SHIP_OPT_OUT,
  type ShipRepoView,
} from "../../../src/shared/index.js";
import { GlobList } from "../form.js";
import { ActionError, Seg, useAction } from "../ui.js";
import { adminsOnly, useShipAdmin } from "./admin.js";
import { putRepoShip } from "./level-menu.js";
import { LEVEL } from "./levels.js";

// A repository's Ship options under its row: what its Ship level fixes
// without being asked, whose pull requests it acts on, and whose it leaves
// to people. Where its level is lower, ocra fixes only when asked, and the
// switches wait.

type Runs = "all" | "listed";

const FIXES: { key: "checks" | "conflicts" | "drafts" | "merge"; name: string; says: string }[] = [
  {
    key: "checks",
    name: "Fix failed checks",
    says: "Reads the failed job's log and commits a fix. A check that also fails on the base branch is left alone.",
  },
  {
    key: "conflicts",
    name: "Keep the branch current",
    says: "Merges the base branch in one merge commit when it conflicts, or when being behind is all that holds the merge. Never a rebase or a force-push.",
  },
  {
    key: "drafts",
    name: "Ship drafts too",
    says: "Off: a draft waits until it is ready for review.",
  },
  {
    key: "merge",
    name: "Merge when ready",
    says: "Once a pull request has nothing left to fix, ocra sets it to merge when ready as its author, where the author allowed it. A push disarms it.",
  },
];

const ROUNDS = Array.from({ length: MAX_SHIP_ROUNDS }, (_, i) => ({
  value: i + 1,
  label: String(i + 1),
}));

export function RepoShip(props: { r: AutoReviewRepoView; onChanged: () => void }) {
  const { r } = props;
  const [set, setSet] = useState<ShipRepoView>(r.ship);
  const save = useAction((change: Partial<ShipRepoView>) => putRepoShip(r.id, change));
  const change = async (next: Partial<ShipRepoView>) => {
    const before = set;
    setSet({ ...set, ...next });
    const saved = await save.run(next);
    setSet(saved ?? before);
    if (saved) props.onChanged();
  };
  const admin = useShipAdmin();
  const ships = set.level === "ship";
  const [told, setTold] = useState(r.ship.instructions ?? "");
  const runs: Runs = set.runsFor === null ? "all" : "listed";
  return (
    <section className="repo-token stack" aria-label={`Ship options in ${r.fullName}`}>
      <div className="strong">Ship options</div>
      <p className="muted small m-0">
        {ships
          ? "At Ship, ocra fixes critical findings and warnings without being asked, then reviews again, until the pull request is ready to merge."
          : `At ${LEVEL[set.level].name}, ocra fixes only when someone asks. These apply at Ship.`}
      </p>
      {admin.known && !admin.may(r) && <p className="subtle small m-0">{adminsOnly(r)}</p>}
      <fieldset className="ship-fieldset stack" disabled={!admin.may(r)}>
        {FIXES.map((f) => (
          <div key={f.key} className="ship-switch-row">
            <Switch
              aria-label={`${f.name} in ${r.fullName}`}
              checked={set[f.key]}
              disabled={!ships || save.busy}
              onCheckedChange={(on) => change({ [f.key]: on })}
            />
            <span className="stack-tight">
              <span>{f.name}</span>
              <span className="subtle small">{f.says}</span>
            </span>
          </div>
        ))}
        <div className="stack-tight">
          <span>Rounds on one pull request</span>
          <span className="subtle small">
            After this many, ocra fixes only when someone asks, up to {MAX_SHIP_ROUNDS} in all.
          </span>
          <div className="ship-seg">
            <Seg
              label={`Fix rounds Ship starts on one pull request in ${r.fullName}`}
              value={set.rounds}
              options={ROUNDS}
              onChange={(rounds) => change({ rounds })}
            />
          </div>
        </div>
        <div className="stack-tight">
          <span>Runs for</span>
          <div className="ship-seg">
            <Seg
              label={`Whose pull requests Ship acts on in ${r.fullName}`}
              value={runs}
              options={[
                { value: "all", label: "All authors" },
                { value: "listed", label: "Only these people" },
              ]}
              onChange={(v) => change({ runsFor: v === "all" ? null : (set.runsFor ?? []) })}
            />
          </div>
        </div>
        {runs === "listed" && (
          <GlobList
            label={`Add a login whose pull requests Ship acts on in ${r.fullName}`}
            placeholder="Login"
            value={set.runsFor ?? []}
            onChange={(runsFor) => change({ runsFor })}
          />
        )}
        {runs === "listed" && set.runsFor?.length === 0 && (
          <span className="subtle small">
            Until you add someone, Ship acts on nobody's pull requests.
          </span>
        )}
        <div className="stack-tight">
          <span>Excluded people</span>
          <span className="subtle small">ocra fixes their pull requests only when asked.</span>
        </div>
        <GlobList
          label={`Add a login Ship leaves alone in ${r.fullName}`}
          placeholder="Login"
          value={set.excluded}
          onChange={(excluded) => change({ excluded })}
        />
        <div className="stack-tight">
          <label htmlFor={`fix-instructions-${r.id}`}>Fix instructions</label>
          <span className="subtle small">
            What every fix ocra commits here should follow: house style, what to leave alone. ocra
            still never edits CI, manifests or tests' assertions.
          </span>
          <textarea
            id={`fix-instructions-${r.id}`}
            className="input ship-instructions"
            rows={4}
            maxLength={MAX_SHIP_INSTRUCTIONS}
            placeholder="Use early returns. Keep error messages in English."
            value={told}
            onChange={(e) => setTold(e.target.value)}
          />
          <div className="row-gap center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={save.busy}
              disabled={told.trim() === (set.instructions ?? "")}
              onClick={() => change({ instructions: told.trim() || null })}
            >
              Save instructions
            </Button>
            <span className="subtle small">
              {told.length} / {MAX_SHIP_INSTRUCTIONS}
            </span>
          </div>
        </div>
      </fieldset>
      <p className="muted small m-0">
        To skip one pull request, add <code className="mono">{SHIP_OPT_OUT}</code> to its
        description.
      </p>
      {save.error !== null && <ActionError what="change it" error={save.error} />}
    </section>
  );
}
