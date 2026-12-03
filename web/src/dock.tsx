import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CloseGlyph } from "./glyphs.js";
import { useMedia } from "./media.js";

// Below this width the dock covers the page (drawer.css), so it acts as a dialog.
const COVERS = "(max-width: 1100px)";

/**
 * A panel docked beside the page, which makes room for it rather than going
 * under it, so the page stays readable and usable while it is open. On a
 * narrow window it covers the page instead.
 */
export function Dock(props: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  // Read when a key closes it, so a page that renders again does not take the focus back.
  const close = useRef(props.onClose);
  close.current = props.onClose;
  const covers = useMedia(COVERS);
  useEffect(() => {
    if (!covers) return;
    const behind = [...document.body.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== panel.current && !el.inert,
    );
    for (const el of behind) el.inert = true;
    return () => {
      for (const el of behind) el.inert = false;
    };
  }, [covers]);
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const field = panel.current?.querySelector<HTMLElement>("textarea, input");
    field?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && panel.current?.contains(document.activeElement)) close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <aside
      ref={panel}
      className="dock"
      aria-label={props.title}
      {...(covers ? { role: "dialog", "aria-modal": true } : {})}
    >
      <div className="drawer-head">
        <h2>{props.title}</h2>
        <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close">
          <CloseGlyph />
        </button>
      </div>
      <div className="dock-body">{props.children}</div>
    </aside>,
    document.body,
  );
}
