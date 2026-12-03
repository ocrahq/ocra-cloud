import { type ReactNode, type RefObject, type SubmitEvent, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CloseGlyph } from "./glyphs.js";

// What the console opens over or beside a page: a drawer from the right, a
// dialog in the middle, or a panel docked beside the page. Each is a head
// with a title and Close, a body, and a foot; with `onSubmit` the body and
// foot are one form.

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusables = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];

/**
 * Takes focus into the panel when it opens (its body's first field, else the
 * panel), and gives focus back to what had it when it closes.
 */
export function useTakeFocus(panel: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = panel.current;
    if (!root) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const body = root.querySelector<HTMLElement>(".sheet-body");
    const first = body ? focusables(body)[0] : undefined;
    (first ?? root).focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [panel]);
}

/** Keeps Tab inside the panel, from its last control back to its first. */
function useTrapTab(panel: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = panel.current;
    if (!root) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const all = focusables(root);
      const at = all.indexOf(document.activeElement as HTMLElement);
      const edge = e.shiftKey ? 0 : all.length - 1;
      if (all.length > 0 && at !== edge && at !== -1) return;
      e.preventDefault();
      all.at(e.shiftKey ? -1 : 0)?.focus();
    };
    root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  }, [panel]);
}

export type SheetProps = {
  title: string;
  /** The heading, when it says more than the accessible name. */
  heading?: ReactNode;
  onClose: () => void;
  onSubmit?: (e: SubmitEvent) => void;
  foot?: ReactNode;
  children: ReactNode;
};

/** The head, body and foot every sheet has: one form when it submits. */
export function SheetFrame(props: SheetProps) {
  const inner = (
    <>
      <div className="sheet-head">
        <h2>{props.heading ?? props.title}</h2>
        <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close">
          <CloseGlyph />
        </button>
      </div>
      <div className="sheet-body">{props.children}</div>
      {props.foot && <div className="sheet-foot">{props.foot}</div>}
    </>
  );
  return props.onSubmit ? (
    <form className="sheet-frame" onSubmit={props.onSubmit} aria-label={props.title}>
      {inner}
    </form>
  ) : (
    inner
  );
}

/**
 * A sheet over the page, which waits for it: the page under a scrim, focus
 * and Tab kept inside, and Escape, the scrim or Close to leave.
 */
export function ModalSheet(props: SheetProps & { kind: "drawer" | "dialog" }) {
  const { onClose, kind, ...frame } = props;
  const panel = useRef<HTMLElement>(null);
  useTakeFocus(panel);
  useTrapTab(panel);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const sheet = (
    <section
      ref={panel}
      className={kind}
      role="dialog"
      aria-modal="true"
      aria-label={props.title}
      tabIndex={-1}
    >
      <SheetFrame {...frame} onClose={onClose} />
    </section>
  );
  // On the body, so a positioned ancestor's stacking context cannot put it under the top bar.
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      {kind === "dialog" ? <div className="dialog-place">{sheet}</div> : sheet}
    </>,
    document.body,
  );
}
