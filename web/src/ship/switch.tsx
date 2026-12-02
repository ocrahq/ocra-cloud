import ArrowRightLeft from "lucide-react/icons/arrow-right-left";
import { useEffect } from "react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import type { ShipMode } from "../../../src/shared/index.js";
import { useToast } from "../toast.js";
import { ModeMark } from "./mark.js";
import { beatDone, beatTo, type ModeBeat, openShipSetup, saveShip } from "./state.js";

// The ocra eyes and the mode's name at the top of the rail switch the console between Classic
// and Ship mode. The first click, before the setup is done, opens it; later
// clicks switch straight away with the saved setup, and a toast can take
// the switch back.

/** How long the frame keeps a switch's motion: the wave, then the mark settling (ship.css). */
const BEAT_MS = 1600;

/** Switches the console's mode, animated, with a toast that takes it back. */
export function useModeSwitch() {
  const toast = useToast();
  const switchTo = async (mode: ShipMode, undoable = true): Promise<void> => {
    beatTo(mode);
    try {
      await saveShip({ mode });
    } catch {
      beatTo(mode === "ship" ? "classic" : "ship");
      toast("The mode did not change. Try again.", "error");
      return;
    }
    const undo = {
      label: "Undo",
      run: () => void switchTo(mode === "ship" ? "classic" : "ship", false),
    };
    toast(
      mode === "ship"
        ? { title: "Ship mode is on", body: "Using your saved setup." }
        : { title: "Back to Classic", body: "Nothing on your repositories changed." },
      undefined,
      undoable ? undo : undefined,
    );
  };
  return switchTo;
}

const TIP = {
  setup: { title: "Set up Ship mode", body: "ocra takes pull requests to ready to merge" },
  switch: { title: "Switch to Ship mode", body: "Uses your saved setup" },
  ship: { title: "Switch to Classic", body: "Nothing on your repositories changes" },
};

/**
 * The rail's brand as the mode switch. `setUp`: undefined until the
 * account's settings arrive, when a click does nothing yet.
 */
export function ModeSwitch(props: { ship: boolean; setUp: boolean | undefined; row: boolean }) {
  const switchTo = useModeSwitch();
  const tip = props.ship ? TIP.ship : props.setUp ? TIP.switch : TIP.setup;
  const click = () => {
    if (props.setUp === undefined) return;
    if (props.ship) void switchTo("classic");
    else if (props.setUp) void switchTo("ship");
    else openShipSetup();
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className="rail-brand mode-switch"
            aria-label={`${props.ship ? "Ship" : "Classic"} mode. ${tip.title}`}
            onClick={click}
          />
        }
      >
        <ModeMark />
        <span className="rail-label">
          {props.ship ? "Ship" : "Classic"}
          <ArrowRightLeft size={14} className="mode-hint" />
        </span>
      </TooltipTrigger>
      <TooltipPopup side={props.row ? "bottom" : "right"} sideOffset={12}>
        <span className="mode-tip">
          <span className="strong">{tip.title}</span>
          <span className="mode-tip-body">{tip.body}</span>
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * The switch's wave: rings from the ocra eyes across the frame, out when
 * Ship mode comes on, back into the eyes when it goes. It ends the beat.
 */
export function ModeWave(props: { beat: ModeBeat | null }) {
  const n = props.beat?.n;
  useEffect(() => {
    if (n === undefined) return;
    const done = setTimeout(() => beatDone(n), BEAT_MS);
    return () => clearTimeout(done);
  }, [n]);
  if (!props.beat) return null;
  return (
    <div
      key={props.beat.n}
      className={`mode-wave${props.beat.to === "classic" ? " back" : ""}`}
      aria-hidden="true"
    />
  );
}

/** The frame's classes for the mode and a switch under way. */
export function modeClasses(ship: boolean, beat: ModeBeat | null): string {
  const mode = ship ? " ship" : "";
  if (!beat) return mode;
  return `${mode} mode-moving to-${beat.to} beat-${beat.n % 2 ? "a" : "b"}`;
}
