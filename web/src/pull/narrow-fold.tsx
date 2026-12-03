import { type ReactNode, useId, useState } from "react";

/**
 * Rows that stay in view on a wide page and fold behind one line when the page
 * goes to one column, so what is in the way, and the code, come first on a phone.
 */
export function NarrowFold(props: { label: ReactNode; tag?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const body = useId();
  return (
    <div className="narrow-fold" data-open={open || undefined}>
      <button
        type="button"
        className="narrow-fold-toggle"
        aria-expanded={open}
        aria-controls={body}
        onClick={() => setOpen(!open)}
      >
        <span className="fold" aria-hidden="true" />
        <span className="req-label">{props.label}</span>
        {props.tag && <span className="req-tag subtle small">{props.tag}</span>}
      </button>
      <div id={body} className="narrow-fold-body">
        {props.children}
      </div>
    </div>
  );
}
