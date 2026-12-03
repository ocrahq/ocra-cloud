import type { LucideIcon } from "lucide-react";
import { type ReactNode, type SubmitEvent, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Switch } from "@/components/ui/switch";
import { useFocusInside } from "./drawer.js";
import { CloseGlyph } from "./glyphs.js";

/**
 * A window over the page for one decision the user makes and sends, such as
 * a review: the page waits behind a scrim, Escape or the scrim closes it,
 * and Mod+Enter sends from any field.
 */
export function Dialog(props: {
  title: string;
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
        <form
          className="dialog-frame"
          onSubmit={props.onSubmit}
          aria-label={props.title}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              const send = e.currentTarget.querySelector<HTMLButtonElement>("[type=submit]");
              if (send && !send.disabled) e.currentTarget.requestSubmit(send);
            }
          }}
        >
          <div className="dialog-head">
            <h2 className="grow">{props.title}</h2>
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

/** An on or off choice as one of a dialog's rows: its icon, its name, the switch at the end. */
export function SwitchRow(props: {
  icon: LucideIcon;
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  title?: string;
}) {
  const Icon = props.icon;
  return (
    <div className="dialog-row" title={props.title}>
      <Icon size={16} aria-hidden="true" />
      <span className="dialog-row-label">{props.label}</span>
      <Switch
        className="dialog-row-mark"
        aria-label={props.label}
        checked={props.checked}
        onCheckedChange={props.onChange}
      />
    </div>
  );
}

/** A short field as one of a dialog's rows: its icon and name, the value typed beside them. */
export function FieldRow(props: {
  icon: LucideIcon;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  maxLength?: number;
  suffix?: string;
}) {
  const Icon = props.icon;
  return (
    <label className="dialog-row field-row">
      <Icon size={16} aria-hidden="true" />
      <span className="dialog-row-name">{props.label}</span>
      <span className="field-row-value">
        <input
          className={props.mono ? "mono" : undefined}
          aria-label={props.label}
          value={props.value}
          placeholder={props.placeholder}
          maxLength={props.maxLength}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.suffix && <span className="field-row-suffix mono">{props.suffix}</span>}
      </span>
    </label>
  );
}
