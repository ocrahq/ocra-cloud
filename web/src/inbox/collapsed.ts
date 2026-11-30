import { useState } from "react";
import { storedJson } from "../stored.js";

const kept = storedJson("ocra-inbox-collapsed");

function read(): Set<string> {
  const keys = kept.read();
  return new Set(Array.isArray(keys) ? (keys as string[]) : []);
}

/** Which sections this browser keeps folded. */
export function useCollapsed() {
  const [collapsed, set] = useState(read);
  const toggle = (key: string) =>
    set((c) => {
      const next = new Set(c);
      if (!next.delete(key)) next.add(key);
      kept.write([...next]);
      return next;
    });
  return { collapsed, toggle };
}
