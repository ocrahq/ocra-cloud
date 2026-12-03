import { createContext, type ReactNode, useContext, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SheetFrame, type SheetProps, useTakeFocus } from "./sheet.js";

// A panel docked beside the page, under its bar: the page makes room for it
// rather than going under it, so both are read and used at once. Under 900 px
// it covers the page instead.

const Slot = createContext<HTMLElement | null>(null);

/** Where a page's dock goes: after the page, in the frame's row. */
export function DockHost(props: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <Slot.Provider value={slot}>
      {props.children}
      <div className="dock-slot" ref={setSlot} />
    </Slot.Provider>
  );
}

/** Takes focus when it opens and gives it back when it closes; Escape inside it closes it. */
export function Dock(props: SheetProps) {
  const slot = useContext(Slot);
  const panel = useRef<HTMLElement>(null);
  useTakeFocus(panel);
  return createPortal(
    <aside
      ref={panel}
      className="dock"
      aria-label={props.title}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.stopPropagation();
        props.onClose();
      }}
    >
      <SheetFrame {...props} />
    </aside>,
    slot ?? document.body,
  );
}
