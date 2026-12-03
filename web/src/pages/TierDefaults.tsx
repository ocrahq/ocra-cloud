import { type SubmitEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ProviderInfo } from "../api.js";
import { Dialog } from "../dialog.js";
import type { Effort, Tier } from "../prefs.js";
import { ProviderLogo } from "../provider-logo.js";
import { modelTitle } from "../review-chat/model-picker.js";
import { Seg } from "../ui.js";
import { type Chain, ChainEditor, type ModelInfo, split } from "./model-chain.js";

// The three tier defaults: one line each saying what the tier runs, edited
// in a dialog so the page stays a summary.

const TIER_TEXT: Record<Tier, { label: string; hint: string }> = {
  standard: { label: "Standard", hint: "Reviews the code" },
  light: { label: "Light", hint: "Docs, AGENTS.md and helper work" },
  top: { label: "Top", hint: "The judge" },
};

type TierValue = { chain: Chain; effort: Effort | undefined };

export function TierDefaults(props: {
  tiers: readonly Tier[];
  usable: ProviderInfo[];
  info: Record<string, ModelInfo[]>;
  value: (t: Tier) => TierValue;
  effortsOf: (model: string | undefined) => Effort[];
  onChange: (t: Tier, next: TierValue) => void;
}) {
  const [open, setOpen] = useState<Tier | null>(null);
  return (
    <div className="section card">
      <div className="card-head">
        <h2>Tier defaults</h2>
        <span className="subtle small">Every agent uses its tier unless set below.</span>
      </div>
      {props.tiers.map((t) => {
        const { chain, effort } = props.value(t);
        return (
          <div className="list-row tier-row" key={t}>
            <div className="tier-label">
              <div className="strong">{TIER_TEXT[t].label}</div>
              <div className="subtle small">{TIER_TEXT[t].hint}</div>
            </div>
            <TierSummary chain={chain} effort={effort} usable={props.usable} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Edit the ${TIER_TEXT[t].label.toLowerCase()} tier`}
              onClick={() => setOpen(t)}
            >
              Edit
            </Button>
          </div>
        );
      })}
      {open && (
        <TierDialog
          key={open}
          tier={open}
          initial={props.value(open)}
          usable={props.usable}
          info={props.info}
          effortsOf={props.effortsOf}
          onClose={() => setOpen(null)}
          onDone={(next) => {
            props.onChange(open, next);
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}

/** The tier's first model by name with its provider's mark, then its fallbacks and effort, quieter. */
function TierSummary(props: { chain: Chain; effort: Effort | undefined; usable: ProviderInfo[] }) {
  const [first, ...rest] = props.chain;
  const quiet = [
    rest.length ? `then ${rest.map((m) => modelTitle(m)).join(", ")}` : "",
    props.effort ? `effort ${props.effort}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (!first) {
    return <span className="tier-models subtle">The repository's default</span>;
  }
  const { provider } = split(first);
  const label = props.usable.find((p) => p.name === provider)?.label ?? provider;
  return (
    <span className="tier-models">
      <ProviderLogo name={provider} label={label} model={split(first).model} size={20} />
      <span className="tier-model">{modelTitle(first)}</span>
      {quiet && <span className="tier-quiet subtle small">{quiet}</span>}
    </span>
  );
}

function TierDialog(props: {
  tier: Tier;
  initial: TierValue;
  usable: ProviderInfo[];
  info: Record<string, ModelInfo[]>;
  effortsOf: (model: string | undefined) => Effort[];
  onClose: () => void;
  onDone: (next: TierValue) => void;
}) {
  const [chain, setChain] = useState(props.initial.chain);
  const [effort, setEffort] = useState(props.initial.effort);
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    props.onDone({ chain, effort });
  };
  const { label, hint } = TIER_TEXT[props.tier];
  return (
    <Dialog
      title={`${label} tier`}
      onClose={props.onClose}
      onSubmit={submit}
      foot={
        <>
          <Button type="button" variant="destructive-outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit">Done</Button>
        </>
      }
    >
      <section className="tier-section">
        <div className="tier-section-head">
          <h3>Models</h3>
          <span className="subtle small">
            {hint}. Each fallback runs when the one above it fails.
          </span>
        </div>
        <ChainEditor chain={chain} usable={props.usable} info={props.info} onChange={setChain} />
      </section>
      <TierEffort
        value={effort}
        levels={[...new Set(chain.flatMap((m) => props.effortsOf(m)))]}
        without={chain.filter((m) => effort && !props.effortsOf(m).includes(effort))}
        onChange={setEffort}
      />
    </Dialog>
  );
}

/** The tier's reasoning effort, sent with each model of its chain; Default leaves it to the model. */
function TierEffort(props: {
  value: Effort | undefined;
  levels: Effort[];
  /** The chain's models that do not take the level picked: they run at their own default. */
  without: string[];
  onChange: (e: Effort | undefined) => void;
}) {
  const levels =
    props.value && !props.levels.includes(props.value)
      ? [...props.levels, props.value]
      : props.levels;
  return (
    <section className="tier-section">
      <div className="tier-section-head">
        <h3>Effort for this tier</h3>
        <span className="subtle small">
          Sent with every model above, fallbacks included. A model that takes no effort level runs
          at its own default.
        </span>
      </div>
      {levels.length === 0 ? (
        <p className="tier-effort-none subtle small">None of these models takes an effort level.</p>
      ) : (
        <Seg
          label="Reasoning effort"
          value={props.value ?? ""}
          options={[
            { value: "", label: "Default" },
            ...levels.map((l) => ({ value: l, label: l[0]?.toUpperCase() + l.slice(1) })),
          ]}
          onChange={(v) => props.onChange((v || undefined) as Effort | undefined)}
        />
      )}
      {props.value && props.without.length > 0 && (
        <p className="tier-effort-none subtle small">
          {props.without.map((m) => modelTitle(m)).join(", ")}{" "}
          {props.without.length === 1 ? "takes" : "take"} no {props.value} effort and{" "}
          {props.without.length === 1 ? "runs" : "run"} at its own default.
        </p>
      )}
    </section>
  );
}
