import ArrowUp from "lucide-react/icons/arrow-up";
import Eraser from "lucide-react/icons/eraser";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { IconButton } from "../icon-button.js";
import { ModelPicker } from "./model-picker.js";

const MAX_QUESTION = 4_000;

/**
 * The question and everything about sending it in one field: what it is about
 * on a chip over the text, the model and Ask on a bar under it.
 */
export function Composer(props: {
  field: RefObject<HTMLTextAreaElement | null>;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** What the question is about, as a chip over the text. */
  context?: ReactNode;
  models: readonly string[];
  model: string | null;
  onModel: (model: string) => void;
  pending: boolean;
  /** Shown only while there is a conversation to clear. */
  onClear?: () => void;
}) {
  const off = props.model === null;
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    props.onSend();
  };
  return (
    <div className={`chat-composer${off ? " is-off" : ""}`}>
      {props.context && <div className="chat-context">{props.context}</div>}
      <textarea
        ref={props.field}
        aria-label={props.label}
        rows={2}
        maxLength={MAX_QUESTION}
        placeholder={props.placeholder}
        value={props.value}
        disabled={off}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={onKey}
      />
      <div className="chat-tools">
        {props.model && (
          <ModelPicker
            models={props.models}
            value={props.model}
            disabled={props.pending}
            onChange={props.onModel}
          />
        )}
        <span className="grow" />
        {props.onClear && (
          <IconButton
            label="Clear conversation"
            icon={Eraser}
            disabled={props.pending}
            onClick={props.onClear}
          />
        )}
        <IconButton
          label="Ask"
          icon={ArrowUp}
          variant="default"
          className="chat-send"
          loading={props.pending}
          disabled={!props.value.trim() || off}
          onClick={props.onSend}
        />
      </div>
    </div>
  );
}
