import Ellipsis from "lucide-react/icons/ellipsis";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";

export type RowAction = {
  label: string;
  run: () => void;
  disabled?: boolean;
  /** Cannot be undone: set apart at the menu's end, in the warning colour. */
  destructive?: boolean;
};

/** What is done to a row now and then, behind one button, so the row keeps what is set on it every day. */
export function RowMenu(props: { label: string; actions: RowAction[] }) {
  const plain = props.actions.filter((a) => !a.destructive);
  const destructive = props.actions.filter((a) => a.destructive);
  const item = (a: RowAction) => (
    <MenuItem
      key={a.label}
      {...(a.disabled && { disabled: true })}
      {...(a.destructive && { variant: "destructive" as const })}
      onClick={a.run}
    >
      {a.label}
    </MenuItem>
  );
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost" size="icon-sm" />} aria-label={props.label}>
        <Ellipsis aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {plain.map(item)}
        {plain.length > 0 && destructive.length > 0 && <MenuSeparator />}
        {destructive.map(item)}
      </MenuPopup>
    </Menu>
  );
}
