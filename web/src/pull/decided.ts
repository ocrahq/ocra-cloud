import { useState } from "react";

/** Findings marked fixed or dismissed on this page, which leave its diff at once. */
export function useDecided(onChange?: () => void) {
  const [decided, setDecided] = useState<ReadonlySet<string>>(new Set());
  return {
    has: (id: string) => decided.has(id),
    decide: (id: string, gone: boolean) => {
      setDecided((was) => {
        const now = new Set(was);
        if (gone) now.add(id);
        else now.delete(id);
        return now;
      });
      onChange?.();
    },
  };
}
