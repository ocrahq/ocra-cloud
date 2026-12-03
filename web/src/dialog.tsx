import { ModalSheet, type SheetProps } from "./sheet.js";

/**
 * A short task finished in place, over the page it is about: what is written
 * and chosen there is sent from its foot. With `onSubmit` its body and foot
 * are one form, named like the dialog.
 */
export function Dialog(props: SheetProps) {
  return <ModalSheet kind="dialog" {...props} />;
}
