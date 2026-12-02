import CheckCheck from "lucide-react/icons/check-check";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { IconButton } from "../icon-button.js";

type Arrange = {
  edit: () => void;
  up: (() => void) | undefined;
  down: (() => void) | undefined;
  hide: () => void;
};

/** What can be done with one section of the inbox; a move is left out at either end. A group by status cannot be arranged, so its one action is an icon button, shown while something is unread. */
export function SectionMenu(props: {
  title: string;
  arrange?: Arrange;
  markRead: (() => void) | undefined;
}) {
  const { arrange } = props;
  if (!arrange) {
    return props.markRead ? (
      <IconButton label="Mark all read" icon={CheckCheck} onClick={props.markRead} />
    ) : null;
  }
  return (
    <Menu>
      <MenuTrigger className="icon-btn" aria-label={`Section ${props.title}`}>
        ⋯
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuItem disabled={!props.markRead} onClick={props.markRead}>
          Mark all read
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={arrange.edit}>Edit</MenuItem>
        <MenuItem disabled={!arrange.up} onClick={arrange.up}>
          Move up
        </MenuItem>
        <MenuItem disabled={!arrange.down} onClick={arrange.down}>
          Move down
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={arrange.hide}>Hide</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
