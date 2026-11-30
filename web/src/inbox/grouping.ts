import { useState } from "react";
import { stored } from "../stored.js";
import type { InboxGrouping } from "./sections.js";

const kept = stored("ocra.inbox.grouping");

const keptGrouping = (): InboxGrouping | null => {
  const value = kept.read();
  return value === "views" || value === "status" ? value : null;
};

/** How this browser sections the inbox: as the user last picked, else by status in Ship mode and by views in Classic. */
export function useGrouping(ship: boolean) {
  const [picked, setPicked] = useState(keptGrouping);
  const pick = (grouping: InboxGrouping) => {
    kept.write(grouping);
    setPicked(grouping);
  };
  return { grouping: picked ?? (ship ? "status" : "views"), pick } as const;
}
