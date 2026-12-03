import { type ReactNode, type SubmitEvent, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useFocusInside } from "./drawer.js";
import { CloseGlyph } from "./glyphs.js";

/**
 * A window over the page for one decision the user makes and sends, such as
 * a review: the page waits behind a scrim, Escape or the scrim closes it.
 */
export function Dialog(props: {
  title: string;
  /** A line under the title on what the decision is about. */
  note?: ReactNode;
  onClose: () => void;
  onSubmit: (e: SubmitEvent) => void;
  foot: ReactNode;
  children: ReactNode;
}) {
  const { onClose } = props;
  const panel = useRef<HTMLDivElement>(null);
  useFocusInside(panel);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        tabIndex={-1}
      >
        <form className="dialog-frame" onSubmit={props.onSubmit} aria-label={props.title}>
          <div className="dialog-head">
            <div className="grow">
              <h2>{props.title}</h2>
              {props.note && <p className="subtle small m-0">{props.note}</p>}
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseGlyph />
            </button>
          </div>
          <div className="dialog-body">{props.children}</div>
          <div className="dialog-foot">{props.foot}</div>
        </form>
      </div>
    </>,
    document.body,
  );
}
