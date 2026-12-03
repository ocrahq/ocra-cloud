import Plus from "lucide-react/icons/plus";
import X from "lucide-react/icons/x";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { parseModelId } from "../../../src/shared/index.js";
import type { ProviderInfo } from "../api.js";
import type { Effort } from "../prefs.js";
import { ModelField } from "./model-field.js";

// The model chain and effort fields the Agents & models page edits: a tier's
// default in its dialog, an agent's override in its table row.

export type Chain = string[];
export type ModelInfo = { id: string; efforts: Effort[] };

/** A row's model; the editor writes only ocra-<provider>/<model> names. */
export const split = (m: string) => parseModelId(m) ?? { provider: "", model: m };

export function EffortSelect(props: {
  value: Effort | undefined;
  inherit?: Effort | undefined;
  levels: Effort[];
  onChange: (e: Effort | undefined) => void;
}) {
  const levels =
    props.value && !props.levels.includes(props.value)
      ? [...props.levels, props.value]
      : props.levels;
  if (levels.length === 0) {
    return <span className="subtle small">No effort levels</span>;
  }
  return (
    <select
      className="input"
      aria-label="Reasoning effort"
      value={props.value ?? ""}
      onChange={(e) => props.onChange((e.target.value || undefined) as Effort | undefined)}
    >
      <option value="">{props.inherit ? `Tier (${props.inherit})` : "Default"}</option>
      {levels.map((l) => (
        <option key={l} value={l}>
          {l}
        </option>
      ))}
    </select>
  );
}

/**
 * A fallback chain as rows of one card: each model's place in the order, its
 * picker and the X that removes it, then a row that adds the next fallback.
 */
export function ChainEditor(props: {
  chain: Chain;
  usable: ProviderInfo[];
  info: Record<string, ModelInfo[]>;
  /** A short quiet note on a model's row, such as an effort it does not take. */
  tag?: (model: string) => string | undefined;
  onChange: (chain: Chain) => void;
}) {
  const rows = props.chain;
  const setAt = (i: number, value: string) =>
    props.onChange(rows.map((m, j) => (j === i ? value : m)));
  return (
    <div className="chain">
      {rows.map((m, i) => (
        <ChainRow
          // biome-ignore lint/suspicious/noArrayIndexKey: a row is a position in the fallback chain
          key={i}
          at={i}
          value={m}
          usable={props.usable}
          info={props.info}
          tag={props.tag?.(m)}
          onChange={(v) => setAt(i, v)}
          onRemove={() => props.onChange(rows.filter((_, j) => j !== i))}
        />
      ))}
      {rows.length < 4 && (
        <button type="button" className="chain-add" onClick={() => props.onChange([...rows, ""])}>
          <Plus size={16} aria-hidden="true" />
          {rows.length ? "Add fallback" : "Add model"}
        </button>
      )}
    </div>
  );
}

/** A chain's row: its place, its picker (whose list spans the row) and its X. */
function ChainRow(props: {
  at: number;
  value: string;
  usable: ProviderInfo[];
  info: Record<string, ModelInfo[]>;
  tag: string | undefined;
  onChange: (value: string) => void;
  onRemove: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const what = props.at === 0 ? "Model" : `Fallback ${props.at}`;
  return (
    <div ref={row} className="chain-row">
      <span className="chain-n" title={props.at === 0 ? "First choice" : what}>
        {props.at + 1}
      </span>
      <ModelField
        value={props.value}
        usable={props.usable}
        info={props.info}
        label={what}
        anchor={row}
        onChange={props.onChange}
      />
      {props.tag && <span className="chain-tag">{props.tag}</span>}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="chain-remove"
        aria-label={`Remove ${what.toLowerCase()}`}
        onClick={props.onRemove}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
