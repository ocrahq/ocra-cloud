import { useEffect, useState } from "react";
import type { SetupState } from "../../src/shared/index.js";
import { api } from "./api.js";

// A self-hosted server answers /api/setup; the hosted service has none. The
// signed-out pages read it once to say the server's own name instead of
// the hosted service's.

/** undefined while it is read; null on the hosted service. */
export type Instance = SetupState | null;

let read: Promise<Instance> | undefined;

const instanceOnce = () => {
  read ??= api<SetupState>("/setup").then(
    (s) => s,
    () => null,
  );
  return read;
};

export function useInstance(): Instance | undefined {
  const [instance, setInstance] = useState<Instance | undefined>(undefined);
  useEffect(() => {
    let live = true;
    instanceOnce().then((i) => live && setInstance(i));
    return () => {
      live = false;
    };
  }, []);
  return instance;
}
