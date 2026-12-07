import { type ReactNode, useState } from "react";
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

function standing(mend: PullMendView, optedOut: boolean): { text: string; tone: StatusTone } {
  if (turning(mend.loop)) return { text: "Fixing", tone: "run" };
  if (stopped(mend.loop)) return { text: "Stopped", tone: "quiet" };
  const ship = mend.ship;
  if (!ship || optedOut || ship.held || ship.level !== "ship") {
    return { text: ship?.level === "review" ? "Review only" : "Fixes when asked", tone: "quiet" };
  }
  if (spent(mend)) return { text: "Rounds used", tone: "quiet" };
  return { text: "Watching", tone: "quiet" };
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

const FIX = <code>@ocra-cloud fix</code>;

/** What ocra does next on the pull request, in one sentence. */
function next(mend: PullMendView, stopping: boolean): ReactNode {
  const loop = mend.loop;
  if (turning(loop)) {
    return stopping
      ? "Commits what it already fixed, then stops."
      : "Commits the fixes, then reviews the new commit.";
  }
  if (stopped(loop)) return <>Waits until someone asks with {FIX}.</>;
  const ship = mend.ship;
  if (ship?.level === "review") return "Reviews each new commit and leaves the fixes to people.";
  if (ship?.level !== "ship") return <>Fixes only when someone asks with {FIX}.</>;
  if (spent(mend)) return <>Fixes more only when someone asks with {FIX}.</>;
  const last = ship.timeline.at(-1);
  if (last?.kind === "merge_armed") return `Merges as ${last.by} once the pull request is ready.`;
  return "Fixes what the review of the next commit finds.";
}

/** The rounds Ship starts on its own here, one segment each: run, running, left. */
function Rounds(props: { mend: PullMendView; from: string }) {
  const loop = props.mend.loop;
  const cap = props.mend.ship?.rounds ?? 0;
  if (!cap) return null;
  const run = loop?.rounds ?? 0;
  const live = turning(loop) ? run + 1 : null;
  const label = live
    ? live <= cap
      ? `Round ${live} of ${cap}`
      : `Round ${live}`
    : run <= cap
      ? `${run} of ${cap} rounds`
      : `${run} rounds`;
  return (
    <div className="ship-rounds">
      <span className="ship-rounds-meter" aria-hidden="true">
        {Array.from({ length: cap }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a segment is its position
            key={i}
            className={i < run ? "on" : i + 1 === live ? "live" : undefined}
          />
        ))}
      </span>
      <span className="ship-rounds-line">
        <span className="ship-rounds-count">{label}</span>
        <span className="ship-source">{props.from}</span>
      </span>
    </div>
  );
}

/** Where the level comes from, for the card's foot. */
const source = (from: string) => (from === "yours" ? "your setting" : "set by the repository");

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A closed or merged pull request's Ship card: what ocra did, and nothing left to steer. */
function ShipDone({ timeline }: { timeline: ShipStepView[] }) {
  if (timeline.length === 0) return null;
  const merged = timeline.some((s) => s.kind === "merged");
  return (
    <section className="card ship-box" aria-label="Ship">
      <div className="ship-box-head">
        <h2 className="card-title grow">Ship</h2>
        <Status tone={merged ? "ok" : "quiet"}>{merged ? "Shipped" : "Closed"}</Status>
      </div>
      <div className="ship-box-body">
        <ShipSteps steps={timeline} />
      </div>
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
  const [stoppingFor, setStoppingFor] = useState<string | null>(null);
  const running = turning(data?.loop ?? null);
  if (!running && stoppingFor !== null) setStoppingFor(null);
  const ship = data?.ship;
  if (!data || !ship) return null;
  if (props.settled) return <ShipDone timeline={ship.timeline} />;
  const optedOut = shipOptedOut(props.description);
  const state = standing(data, optedOut);
  const stopping = (running && stoppingFor === q) || data.loop?.stopping === true;
  const held = running || stopped(data.loop) ? null : heldWhy(data, optedOut);
  const active = ship.level === "ship" && !optedOut && !ship.held;
  const press = async () => {
    const answer = await stop.run();
    if (!answer) return;
    setStoppingFor(answer.outcome === "stopping" ? q : null);
    reload();
  };
  return (
    <section className="card ship-box" aria-label="Ship">
      <div className="ship-box-head">
        <h2 className="card-title grow">Ship</h2>
        <Status tone={state.tone}>{state.text}</Status>
      </div>
      <div className="ship-box-body">
        {active ? (
          <Rounds mend={data} from={capital(source(ship.from))} />
        ) : (
          <span className="ship-source">
            {LEVEL[ship.level].name}, {source(ship.from)}
          </span>
        )}
        <p className="ship-next">
          {held === null && <span className="ship-next-label">Next</span>}
          <span>{held ?? next(data, stopping)}</span>
        </p>
        <ShipSteps steps={ship.timeline} live={running ? (data.loop?.rounds ?? 0) + 1 : null} />
      </div>
      {running && !stopping && (
        <div className="card-foot">
          <Button
            type="button"
            variant="destructive-outline"
            size="sm"
            loading={stop.busy}
            onClick={press}
          >
            Stop shipping
          </Button>
        </div>
      )}
      {stop.error !== null && <ActionError what="stop it" error={stop.error} />}
    </section>
  );
}
