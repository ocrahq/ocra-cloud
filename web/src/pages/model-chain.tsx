import Plus from "lucide-react/icons/plus";
import X from "lucide-react/icons/x";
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

/** A fallback chain: each model one picker, with the X that removes it beside it. */
export function ChainEditor(props: {
  chain: Chain;
  usable: ProviderInfo[];
  info: Record<string, ModelInfo[]>;
  onChange: (chain: Chain) => void;
}) {
  const rows = props.chain;
  const setAt = (i: number, value: string) =>
    props.onChange(rows.map((m, j) => (j === i ? value : m)));
  return (
    <div className="chain">
      {rows.map((m, i) => {
        const what = i === 0 ? "Model" : `Fallback ${i}`;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a row is a position in the fallback chain
          <div key={i} className="chain-row">
            <span className="chain-place quiet-label">{i === 0 ? "Model" : "Fallback"}</span>
            <div className="chain-pick">
              <ModelField
                value={m}
                usable={props.usable}
                info={props.info}
                label={what}
                onChange={(v) => setAt(i, v)}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="chain-remove"
                aria-label={`Remove ${what.toLowerCase()}`}
                onClick={() => props.onChange(rows.filter((_, j) => j !== i))}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          </div>
        );
      })}
      <div className="chain-add">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={rows.length >= 4}
          onClick={() => props.onChange([...rows, ""])}
        >
          <Plus aria-hidden="true" />
          {rows.length ? "Add fallback" : "Add model"}
        </Button>
      </div>
    </div>
  );
}
