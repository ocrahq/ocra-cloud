import Plus from "lucide-react/icons/plus";
import X from "lucide-react/icons/x";
import { memo } from "react";
import { Button } from "@/components/ui/button";
import { formatModelId, parseModelId } from "../../../src/shared/index.js";
import type { ProviderInfo } from "../api.js";
import type { Effort } from "../prefs.js";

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

/** The datalist a model field of this provider suggests from (ModelLists). */
const modelListId = (provider: string) => `models-${provider}`;

/**
 * One list of model ids per usable provider, for every row to share: a list
 * per row repeated ids and up to 2,000 options a row. Memoized, so typing in
 * a row does not render them again.
 */
export const ModelLists = memo(function ModelLists(props: {
  usable: ProviderInfo[];
  info: Record<string, ModelInfo[]>;
}) {
  return (
    <>
      {props.usable.map((p) => (
        <datalist key={p.name} id={modelListId(p.name)}>
          {(props.info[p.name] ?? []).map((x) => (
            <option key={x.id} value={x.id} />
          ))}
        </datalist>
      ))}
    </>
  );
});

/** A fallback chain: each model one field (provider, id, and the X that removes it). */
export function ChainEditor(props: {
  chain: Chain;
  usable: ProviderInfo[];
  onChange: (chain: Chain) => void;
}) {
  const rows = props.chain;
  const setAt = (i: number, value: string) =>
    props.onChange(rows.map((m, j) => (j === i ? value : m)));
  return (
    <div className="chain">
      {rows.map((m, i) => {
        const { provider, model } = split(m);
        const what = i === 0 ? "model" : `fallback ${i}`;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a row is a position in the fallback chain; keying by the model id would remount it on every keystroke
          <div key={`${i}-${provider}`} className="chain-row">
            <span className="chain-place quiet-label">{i === 0 ? "Model" : "Fallback"}</span>
            <div className="chain-field">
              <select
                className="chain-provider"
                aria-label={`Provider of ${what}`}
                value={provider}
                onChange={(e) => setAt(i, formatModelId(e.target.value))}
              >
                {props.usable.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input
                className="mono chain-model"
                aria-label={what[0]?.toUpperCase() + what.slice(1)}
                list={modelListId(provider)}
                placeholder="Model id"
                value={model}
                onChange={(e) => setAt(i, formatModelId(provider, e.target.value))}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="chain-remove"
                aria-label={`Remove ${what}`}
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
          onClick={() => props.onChange([...rows, formatModelId(props.usable[0]?.name ?? "")])}
        >
          <Plus aria-hidden="true" />
          {rows.length ? "Add fallback" : "Add model"}
        </Button>
      </div>
    </div>
  );
}
