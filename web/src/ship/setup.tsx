import GitPullRequest from "lucide-react/icons/git-pull-request";
import ShieldCheck from "lucide-react/icons/shield-check";
import SlidersHorizontal from "lucide-react/icons/sliders-horizontal";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type AutoReviewRepoView,
  SHIP_LEVELS,
  type ShipLevel,
  type ShipSettingsView,
} from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { Drawer } from "../drawer.js";
import { PlatformMark } from "../platform-mark.js";
import { useToast } from "../toast.js";
import { ActionError, Loading, useAction } from "../ui.js";
import { adminsOnly, useShipAdmin } from "./admin.js";
import { classicLevel, LEVEL } from "./levels.js";
import { ShipMark } from "./mark.js";
import { beatTo, closeShipSetup, saveShip } from "./state.js";

// Ship mode's setup, in three steps: what it is, how far ocra goes on
// repositories added from now on, and whether the ones the account has
// take that level too. It is kept, so the ocra eyes switch straight away
// afterwards; Settings, Ship mode runs it again.

type Repos = { repos: AutoReviewRepoView[] };
type Existing = "keep" | "apply";

const STEPS = 3;

export function ShipSetup(props: { settings: ShipSettingsView }) {
  const { settings } = props;
  const [step, setStep] = useState(1);
  const [level, setLevel] = useState<ShipLevel>(settings.newRepos);
  const [existing, setExisting] = useState<Existing>("keep");
  const repos = useRead<Repos>("/auto-review/repos");
  const admin = useShipAdmin();
  const toast = useToast();
  // Before the first setup a repository's Ship level is only the default: what it does now is Classic's.
  const now = (r: AutoReviewRepoView) => (settings.setUp ? r.ship.level : classicLevel(r));
  // A repository the user does not administer keeps the level it has.
  const target = (r: AutoReviewRepoView) =>
    !admin.may(r) ? r.ship.level : existing === "apply" ? level : now(r);
  const finish = useAction(async () => {
    const changed = (repos.data?.repos ?? []).filter((r) => target(r) !== r.ship.level);
    await saveShip({
      setUp: true,
      newRepos: level,
      repos: Object.fromEntries(changed.map((r) => [r.id, target(r)])),
    });
    if (changed.length > 0) repos.reload();
    return true;
  });
  const done = async () => {
    if (!(await finish.run())) return;
    closeShipSetup();
    if (settings.mode === "ship") {
      toast("Ship mode's setup is saved", "success");
      return;
    }
    // The drawer is gone: the shades drop and the wave crosses the frame in view.
    beatTo("ship");
    try {
      await saveShip({ mode: "ship" });
    } catch {
      beatTo("classic");
      toast(
        "Your setup is saved, but Ship mode did not turn on. Click the ocra eyes to try again.",
        "error",
      );
      return;
    }
    toast(
      { title: "Ship mode is on", body: "Change it any time in Settings, Ship mode." },
      "success",
    );
  };
  const last = step === STEPS;
  return (
    <Drawer
      title="Set up Ship mode"
      heading={
        <span className="with-mark ship-setup-title">
          <ShipMark />
          Set up Ship mode
        </span>
      }
      onClose={closeShipSetup}
      foot={
        <>
          <span className="subtle small grow">You can change this later in Settings.</span>
          {step > 1 && (
            <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          {last ? (
            <Button
              type="button"
              loading={finish.busy}
              disabled={(!repos.data && !repos.error) || !admin.known}
              onClick={done}
            >
              {settings.mode === "ship" ? "Save" : "Turn on Ship mode"}
            </Button>
          ) : (
            <Button type="button" onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          )}
        </>
      }
    >
      <div className="ship-steps">
        <div className="ship-meter" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the steps are fixed
            <span key={i} className={i < step ? "on" : undefined} />
          ))}
        </div>
        <span className="subtle small">
          Step {step} of {STEPS}
        </span>
      </div>
      {step === 1 && <Intro />}
      {step === 2 && (
        <>
          <StepHead title="How far should ocra go?">
            On repositories added from now on. You choose for the ones you have next.
          </StepHead>
          <Choices label="How far ocra goes" value={level} onChange={setLevel}>
            {SHIP_LEVELS.map((l) => ({
              value: l,
              name: LEVEL[l].name,
              tag: l === "asked" ? "Recommended" : undefined,
              says: LEVEL[l].says,
            }))}
          </Choices>
        </>
      )}
      {step === 3 && (
        <>
          <StepHead title="What about the repositories you have?">
            {repos.data
              ? repos.data.repos.length === 1
                ? "ocra reviews one repository of yours."
                : `ocra reviews ${repos.data.repos.length} repositories of yours.`
              : "The repositories ocra reviews for you."}
          </StepHead>
          <Choices label="The repositories you have" value={existing} onChange={setExisting}>
            {[
              { value: "keep", name: "Keep them as they are", says: "ocra does what it does now." },
              {
                value: "apply",
                name: `Use ${LEVEL[level].name}`,
                says: "On every repository ocra reviews.",
              },
            ]}
          </Choices>
          {repos.error && !repos.data ? (
            <ActionError what="read your repositories" error={repos.error} />
          ) : !repos.data ? (
            <Loading what="repositories" rows={3} />
          ) : repos.data.repos.length === 0 ? (
            <p className="subtle small m-0">
              No repositories yet. Each one you add starts at {LEVEL[level].name}.
            </p>
          ) : (
            <div className="table-wrap ship-repos">
              <table>
                <caption className="sr-only">Your repositories</caption>
                <thead>
                  <tr>
                    <th scope="col">Repository</th>
                    <th scope="col">Now</th>
                    <th scope="col">In Ship mode</th>
                  </tr>
                </thead>
                <tbody>
                  {repos.data.repos.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="with-mark ship-repo-name">
                          <PlatformMark platform={r.platform} size={14} />
                          <span className="truncate">{r.fullName}</span>
                        </span>
                      </td>
                      <td className="subtle">{LEVEL[now(r)].name}</td>
                      {admin.may(r) || !admin.known ? (
                        <td className={target(r) !== now(r) ? "strong" : "subtle"}>
                          {LEVEL[target(r)].name}
                        </td>
                      ) : (
                        <td className="subtle" title={adminsOnly(r)}>
                          {LEVEL[target(r)].name}, admins only
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {finish.error !== null && <ActionError what="turn on Ship mode" error={finish.error} />}
    </Drawer>
  );
}

function Intro() {
  return (
    <>
      <StepHead title="ocra takes each pull request to ready to merge">
        It calls you only where it needs you.
      </StepHead>
      <div className="ship-points">
        <Point
          icon={<GitPullRequest size={16} aria-hidden="true" />}
          title="Pull requests come first"
        >
          The console opens on your pull requests: what needs you, what ocra is working on and what
          is ready.
        </Point>
        <Point
          icon={<SlidersHorizontal size={16} aria-hidden="true" />}
          title="You choose how far it goes"
        >
          Per repository: review only, fix when asked, or ship.
        </Point>
        <Point
          icon={<ShieldCheck size={16} aria-hidden="true" />}
          title="It never approves or merges"
        >
          A pull request merges by itself only where someone turned on Merge when ready.
        </Point>
      </div>
    </>
  );
}

function StepHead(props: { title: string; children: ReactNode }) {
  return (
    <div className="ship-step-head">
      <h3>{props.title}</h3>
      <p className="subtle m-0">{props.children}</p>
    </div>
  );
}

function Point(props: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="ship-point">
      <span className="ship-point-icon">{props.icon}</span>
      <div>
        <div className="strong">{props.title}</div>
        <div className="subtle">{props.children}</div>
      </div>
    </div>
  );
}

/** One of a few choices, each a row with what it does: radio buttons, so the arrow keys move between them. */
function Choices<T extends string>(props: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  children: { value: T; name: string; says: string; tag?: string | undefined }[];
}) {
  return (
    <div className="ship-choices" role="radiogroup" aria-label={props.label}>
      {props.children.map((c) => (
        <label key={c.value} className={`ship-choice${c.value === props.value ? " on" : ""}`}>
          <input
            type="radio"
            name={props.label}
            value={c.value}
            checked={c.value === props.value}
            onChange={() => props.onChange(c.value)}
          />
          <span className="ship-choice-text">
            <span className="strong">
              {c.name}
              {c.tag && <span className="ship-choice-tag">{c.tag}</span>}
            </span>
            <span className="subtle">{c.says}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
