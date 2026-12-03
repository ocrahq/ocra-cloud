import { ModalSheet, type SheetProps } from "./sheet.js";

/**
 * The side panel a list opens to create or edit one of its records. With
 * `onSubmit` its body and foot are one form, named like the drawer.
 */
export function Drawer(props: SheetProps) {
  return <ModalSheet kind="drawer" {...props} />;
}
