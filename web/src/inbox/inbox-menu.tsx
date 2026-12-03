import Ellipsis from "lucide-react/icons/ellipsis";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import type { InboxGrouping } from "./sections.js";

/** How the inbox is grouped, and what is done to it now and then, behind one button. */
export function InboxMenu(props: {
  grouping: InboxGrouping;
  pick: (g: InboxGrouping) => void;
  newSection: (() => void) | undefined;
  markAllRead: (() => void) | undefined;
  /** "Mark all read", or how many a filter lets through. */
  markAllLabel: string;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost" size="icon-sm" className="inbox-options" />}
        aria-label="Inbox options"
      >
        <Ellipsis aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>Group by</MenuGroupLabel>
          <MenuRadioGroup
            value={props.grouping}
            onValueChange={(v) => props.pick(v === "views" ? "views" : "status")}
          >
            <MenuRadioItem value="status" closeOnClick>
              Status
            </MenuRadioItem>
            <MenuRadioItem value="views" closeOnClick>
              Section
            </MenuRadioItem>
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator />
        {props.newSection && <MenuItem onClick={props.newSection}>New section</MenuItem>}
        <MenuItem disabled={!props.markAllRead} onClick={props.markAllRead}>
          {props.markAllLabel}
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
