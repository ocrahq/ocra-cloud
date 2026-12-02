import ChevronDown from "lucide-react/icons/chevron-down";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Menu, MenuPopup, MenuTrigger } from "@/components/ui/menu";

/** A merge button and, beside it, the menu of how it merges. */
export function MergeSplit(props: { children: ReactNode; options: ReactNode }) {
  return (
    <div className="merge-split">
      {props.children}
      <Menu>
        <MenuTrigger
          render={<Button type="button" variant="outline" size="icon" aria-label="Merge options" />}
        >
          <ChevronDown size={16} aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="end">{props.options}</MenuPopup>
      </Menu>
    </div>
  );
}
