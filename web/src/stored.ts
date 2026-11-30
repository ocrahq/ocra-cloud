import { useState } from "react";

// What this browser keeps between visits. Storage can be missing or refuse
// (a private window, blocked site data, a full quota): a read then finds
// nothing and a write is dropped, so every caller has a default.

export type Stored = { read(): string | null; write(value: string | null): void };

function slot(key: string, storage: () => Storage): Stored {
  return {
    read() {
      try {
        return storage().getItem(key);
      } catch {
        return null;
      }
    },
    write(value) {
      try {
        if (value === null) storage().removeItem(key);
        else storage().setItem(key, value);
      } catch {}
    },
  };
}

/** One key kept until it is forgotten; writing null forgets it. */
export const stored = (key: string): Stored => slot(key, () => localStorage);

/** One key kept while the tab lives. */
export const storedForTab = (key: string, target: Window = window): Stored =>
  slot(key, () => target.sessionStorage);

/** A key kept as JSON; undefined when nothing is kept or it does not parse. */
export function storedJson(key: string) {
  const text = stored(key);
  return {
    read(): unknown {
      try {
        return JSON.parse(text.read() ?? "null") ?? undefined;
      } catch {
        return undefined;
      }
    },
    write: (value: unknown) => text.write(JSON.stringify(value)),
    forget: () => text.write(null),
  };
}

/** A choice this browser keeps: `decode` reads it of what is kept, `encode` says what to keep. */
export function useStored<T>(
  kept: Stored,
  decode: (raw: string | null) => T,
  encode: (value: T) => string | null,
) {
  const [value, set] = useState(() => decode(kept.read()));
  const pick = (next: T) => {
    set(next);
    kept.write(encode(next));
  };
  return [value, pick] as const;
}
