import { useEffect, useSyncExternalStore } from "react";
import type {
  ShipCustom,
  ShipLevel,
  ShipMode,
  ShipSettingsView,
} from "../../../src/shared/index.js";
import { api } from "../api.js";

// Ship mode (beta) as the console draws it: the account's settings, read
// once and shared by the rail, the setup, the settings page and the pages
// that change with the mode. Until they arrive, the mode this browser drew
// last stands in, so the rail does not change under the first paint.

const HINT = "ocra.ship";

/** A change of mode under way: the frame animates it while this stands. */
export type ModeBeat = { to: ShipMode; n: number };

type State = {
  settings: ShipSettingsView | null;
  /** Whether the setup drawer is open. */
  setup: boolean;
  beat: ModeBeat | null;
};

let state: State = { settings: null, setup: false, beat: null };
let reading: Promise<void> | null = null;
let beats = 0;
const listeners = new Set<() => void>();

function set(next: Partial<State>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function hinted(): ShipMode {
  try {
    return localStorage.getItem(HINT) === "ship" ? "ship" : "classic";
  } catch {
    return "classic";
  }
}

function remember(settings: ShipSettingsView): void {
  try {
    if (settings.mode === "ship") localStorage.setItem(HINT, "ship");
    else localStorage.removeItem(HINT);
  } catch {}
}

function keep(settings: ShipSettingsView): void {
  remember(settings);
  set({ settings });
}

function read(): void {
  if (reading) return;
  reading = api<ShipSettingsView>("/auto-review/ship").then(keep, () => {
    // Read again on the next page that asks: Classic stands meanwhile.
    reading = null;
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * Ship mode as the account has it; `able`: the account's pull requests are
 * reviewed by this server, without which Ship has nothing to do and the
 * console stays Classic.
 */
export function useShip(able: boolean) {
  const now = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (able) read();
  }, [able]);
  const mode: ShipMode = !able ? "classic" : (now.settings?.mode ?? hinted());
  return { ...now, mode, ship: mode === "ship" };
}

export type ShipPatch = Partial<Pick<ShipSettingsView, "mode" | "newRepos" | "mine">> & {
  setUp?: true;
  custom?: Partial<ShipCustom>;
  /** New levels of enrolled repositories, by id. */
  repos?: Record<string, ShipLevel>;
};

/** Saves a change of the settings, shown at once and taken back if refused. */
export async function saveShip(patch: ShipPatch): Promise<ShipSettingsView> {
  const before = state.settings;
  if (before) {
    const { repos: _, ...own } = patch;
    keep({
      ...before,
      ...own,
      setUp: before.setUp || patch.setUp === true,
      custom: { ...before.custom, ...patch.custom },
    });
  }
  try {
    const saved = await api<ShipSettingsView>("/auto-review/ship", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
    keep(saved);
    return saved;
  } catch (e) {
    if (before) keep(before);
    throw e;
  }
}

export const openShipSetup = () => set({ setup: true });
export const closeShipSetup = () => set({ setup: false });

/** Starts the frame's animation of a change to `to`. */
export function beatTo(to: ShipMode): void {
  beats += 1;
  set({ beat: { to, n: beats } });
}

/** Ends the animation numbered `n`, unless a later one took its place. */
export function beatDone(n: number): void {
  if (state.beat?.n === n) set({ beat: null });
}

/** Forgets the account's settings, as the cache does on signing out. */
export function forgetShip(): void {
  reading = null;
  set({ settings: null, setup: false, beat: null });
}
