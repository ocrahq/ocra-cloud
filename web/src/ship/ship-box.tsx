import { useState } from "react";
import { Status, type StatusTone } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  type MendStopView,
  type PullMendView,
  type ShipStepView,
  shipOptedOut,
} from "../../../src/shared/index.js";
import { api } from "../api.js";
import { ActionError, useAction, useLoad, usePoll } from "../ui.js";
import { LEVEL } from "./levels.js";
import { ShipSteps } from "./ship-steps.js";

// Ship mode on a pull request's page: how far ocra goes on it and why, what
// its fixes are doing, and Stop shipping, which works as `@ocra-cloud stop` does.

const ACTIVE_MS = 5_000;

type Pull = { platform: string; repo: string; number: number };

const turning = (loop: PullMendView["loop"]) =>
  loop?.state === "queued" || loop?.state === "running";
const stopped = (loop: PullMendView["loop"]) =>
  loop?.outcome === "stopped" || loop?.error === "stopped";

/** Whether the loop ran the rounds Ship starts on its own here. */
const spent = (mend: PullMendView) => !!mend.ship && (mend.loop?.rounds ?? 0) >= mend.ship.rounds;

const ROUNDS_USED =
  "ocra ran the rounds the repository allows here. It fixes more only when someone asks with @ocra-cloud fix.";

const WATCHING = "Nothing to fix now. ocra fixes what the review of the next commit finds.";

function standing(
  mend: PullMendView,
  optedOut: boolean,
): { text: string; tone: StatusTone; why?: string } {
  if (turning(mend.loop)) return { text: "Fixing", tone: "run" };
  if (stopped(mend.loop)) return { text: "Stopped", tone: "quiet" };
  const ship = mend.ship;
  if (!ship || optedOut || ship.held || ship.level !== "ship") {
    return { text: ship?.level === "review" ? "Review only" : "Fixes when asked", tone: "quiet" };
  }
  if (spent(mend)) return { text: "Rounds used", tone: "quiet", why: ROUNDS_USED };
  return { text: "Watching", tone: "quiet", why: WATCHING };
}

/** Which round runs, or how many have, against the rounds Ship starts here. */
function roundsLine(mend: PullMendView): string | null {
  const loop = mend.loop;
  const cap = mend.ship?.rounds;
  if (!loop || !cap) return null;
  if (turning(loop)) {
    const round = loop.rounds + 1;
    return round <= cap ? `Round ${round} of ${cap}` : `Round ${round}`;
  }
  if (loop.rounds === 0) return null;
  return loop.rounds <= cap ? `${loop.rounds} of ${cap} rounds run` : `${loop.rounds} rounds run`;
}

/** Why ocra goes only so far here, when something holds it back. */
function heldWhy(mend: PullMendView, optedOut: boolean): string | null {
  if (optedOut) return "Its description opts out of Ship, so ocra fixes only when asked.";
  if (mend.ship?.held === "excluded")
    return "Its author is on the repository's Excluded people, so ocra fixes only when asked.";
  if (mend.ship?.held === "not_listed")
    return "Its author is not on the repository's Runs for list, so ocra fixes only when asked.";
  return null;
}

/** A closed or merged pull request's Ship card: what ocra did, and nothing left to steer. */
function ShipDone({ timeline }: { timeline: ShipStepView[] }) {
  if (timeline.length === 0) return null;
  const merged = timeline.some((s) => s.kind === "merged");
  return (
    <section className="card card-pad stack" aria-label="Ship">
      <div className="row-gap checks-head">
        <h2 className="card-title grow">Ship</h2>
        <Status tone={merged ? "ok" : "quiet"}>{merged ? "Shipped" : "Closed"}</Status>
      </div>
      <ShipSteps steps={timeline} />
    </section>
  );
}

export function ShipBox(props: {
  pull: Pull;
  description: string | undefined;
  /** Merged or closed: only what ocra did is left to show. */
  settled?: boolean;
  /** Counts up to read again. */
  rev?: number;
}) {
  const q = new URLSearchParams({
    platform: props.pull.platform,
    repo: props.pull.repo,
    number: String(props.pull.number),
  }).toString();
  const { data, reload } = useLoad(
    () => api<PullMendView>(`/auto-review/mends?${q}`),
    [q, props.rev],
  );
  usePoll(turning(data?.loop ?? null), reload, ACTIVE_MS);
  const stop = useAction(() =>
    api<MendStopView>("/auto-review/mends/stop", {
      method: "POST",
      body: JSON.stringify(props.pull),
    }),
  );
  // A round under way commits what it fixed, then ends: Stop shipping has been heard until it does.
  const [stopping, setStopping] = useState(false);
  const ship = data?.ship;
  if (!data || !ship) return null;
  if (props.settled) return <ShipDone timeline={ship.timeline} />;
  const optedOut = shipOptedOut(props.description);
  const state = standing(data, optedOut);
  const held = heldWhy(data, optedOut);
  const rounds = roundsLine(data);
  const press = async () => {
    const answer = await stop.run();
    if (!answer) return;
    setStopping(answer.outcome === "stopping");
    reload();
  };
  return (
    <section className="card card-pad stack" aria-label="Ship">
      <div className="row-gap checks-head">
        <h2 className="card-title grow">Ship</h2>
        <Status tone={state.tone}>{state.text}</Status>
      </div>
      <span className="subtle small">
        {LEVEL[ship.level].name}
        {ship.from === "yours" ? ", your setting for your pull requests" : ", from the repository"}
      </span>
      {rounds && <span className="subtle small">{rounds}</span>}
      <ShipSteps steps={ship.timeline} />
      {held && <span className="subtle small">{held}</span>}
      {state.why && <span className="subtle small">{state.why}</span>}
      {stopped(data.loop) && !turning(data.loop) && (
        <span className="subtle small">
          Stopped. ocra waits until someone asks again with @ocra-cloud fix.
        </span>
      )}
      {turning(data.loop) && stopping && (
        <span className="subtle small">ocra commits what it already fixed, then stops.</span>
      )}
      {turning(data.loop) && !stopping && (
        <div className="row-gap">
          <Button type="button" variant="outline" size="sm" loading={stop.busy} onClick={press}>
            Stop shipping
          </Button>
        </div>
      )}
      {stop.error !== null && <ActionError what="stop it" error={stop.error} />}
    </section>
  );
}
