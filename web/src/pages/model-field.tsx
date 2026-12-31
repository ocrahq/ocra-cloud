import { Popover } from "@base-ui/react/popover";
import Check from "lucide-react/icons/check";
import ChevronsUpDown from "lucide-react/icons/chevrons-up-down";
import CornerDownLeft from "lucide-react/icons/corner-down-left";
import Search from "lucide-react/icons/search";
import { type KeyboardEvent, type RefObject, useMemo, useRef, useState } from "react";
import { formatModelId, parseModelId } from "../../../src/shared/index.js";
import type { ProviderInfo } from "../api.js";
import { ProviderLogo } from "../provider-logo.js";
import { modelTitle } from "../review-chat/model-picker.js";

// One model, picked as a model is named: its mark and name on a field that
// opens the usable providers down a rail beside their models, with a search
// that finds a model across them or takes an id typed in whole.

export type ModelInfo = { id: string };

type Option = { provider: string; id: string };

export function ModelField(props: {
  /** An ocra-<provider>/<model> name, or "" for none yet. */
  value: string;
  usable: ProviderInfo[];
  info: Record<string, ModelInfo[]>;
  label: string;
  /** What the list opens under and spans, when wider than the field (a chain's row). */
  anchor?: RefObject<HTMLElement | null>;
  onChange: (value: string) => void;
}) {
  const picked = parseModelId(props.value);
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState(picked?.provider || props.usable[0]?.name || "");
  const [query, setQuery] = useState("");
  const rail = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const labelOf = (name: string) => props.usable.find((p) => p.name === name)?.label ?? name;
  const tabStop = props.usable.some((p) => p.name === provider) ? provider : props.usable[0]?.name;

  const options = useMemo<Option[]>(() => {
    const q = query.trim().toLowerCase();
    const of = (p: string) => (props.info[p] ?? []).map((m) => ({ provider: p, id: m.id }));
    if (!q) return of(provider);
    return props.usable
      .flatMap((p) => of(p.name))
      .filter((o) => o.id.toLowerCase().includes(q) || modelTitle(o.id).toLowerCase().includes(q));
  }, [query, provider, props.info, props.usable]);
  const typed = query.trim();
  const typedIsListed = options.some((o) => o.id === typed && o.provider === provider);

  const choose = (o: Option) => {
    props.onChange(formatModelId(o.provider, o.id));
    setOpen(false);
  };
  const rows = () => [...(list.current?.querySelectorAll<HTMLElement>("[data-model-row]") ?? [])];
  const stepProvider = (e: KeyboardEvent, index: number) => {
    const count = props.usable.length;
    if (count === 0) return;
    let next: number | undefined;
    if (e.key === "ArrowDown") next = (index + 1) % count;
    else if (e.key === "ArrowUp") next = (index - 1 + count) % count;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = count - 1;
    if (next === undefined) return;
    e.preventDefault();
    const target = props.usable[next];
    if (!target) return;
    setQuery("");
    setProvider(target.name);
    rail.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  const step = (e: KeyboardEvent, by: 1 | -1) => {
    const all = rows();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = all[at + by];
    if (!next && at !== -1 && by === -1)
      list.current?.parentElement?.querySelector("input")?.focus();
    next?.focus();
    e.preventDefault();
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery("");
          setProvider(picked?.provider || props.usable[0]?.name || "");
        }
      }}
    >
      <Popover.Trigger
        className="model-field"
        aria-label={`${props.label}: ${picked?.model ? modelTitle(props.value) : "none"}`}
      >
        {picked?.model ? (
          <>
            <ProviderLogo
              name={picked.provider}
              label={labelOf(picked.provider)}
              model={picked.model}
              size={20}
            />
            <span className="model-field-name">{modelTitle(props.value)}</span>
            <span className="model-field-via">{labelOf(picked.provider)}</span>
          </>
        ) : (
          <span className="model-field-name subtle">Choose a model</span>
        )}
        <ChevronsUpDown className="model-field-chevron" size={14} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="z-50"
          side="bottom"
          align="start"
          sideOffset={4}
          anchor={props.anchor}
        >
          <Popover.Popup
            className="model-pop"
            aria-label={`Choose the ${props.label.toLowerCase()}`}
            onKeyDown={(e) => {
              // The dialog under it closes on Escape too: only the picker goes.
              if (e.key === "Escape") {
                e.stopPropagation();
                setOpen(false);
              }
            }}
          >
            <div
              className="model-pop-rail"
              ref={rail}
              role="tablist"
              aria-label="Providers"
              aria-orientation="vertical"
            >
              {props.usable.map((p, index) => {
                const on = !typed && p.name === provider;
                return (
                  <button
                    key={p.name}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    tabIndex={p.name === tabStop ? 0 : -1}
                    className={`model-pop-provider${on ? " on" : ""}`}
                    title={p.label}
                    aria-label={p.label}
                    onClick={() => {
                      setQuery("");
                      setProvider(p.name);
                    }}
                    onKeyDown={(e) => stepProvider(e, index)}
                  >
                    <ProviderLogo name={p.name} label={p.label} size={24} />
                  </button>
                );
              })}
            </div>
            <div className="model-pop-main">
              <label className="model-pop-search">
                <Search size={16} aria-hidden="true" />
                <input
                  value={query}
                  placeholder="Search models or type an id"
                  aria-label="Search models"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") step(e, 1);
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const first = options[0];
                      if (typed && !typedIsListed && !first) choose({ provider, id: typed });
                      else if (first) choose(first);
                    }
                  }}
                />
              </label>
              <div className="model-pop-head quiet-label">
                {typed ? "Results" : labelOf(provider)}
              </div>
              <div className="model-pop-list" ref={list} role="listbox" aria-label="Models">
                {options.map((o) => {
                  const on = picked?.provider === o.provider && picked?.model === o.id;
                  return (
                    <button
                      key={`${o.provider}/${o.id}`}
                      type="button"
                      role="option"
                      aria-selected={on}
                      data-model-row=""
                      className={`model-row${on ? " on" : ""}`}
                      onClick={() => choose(o)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown") step(e, 1);
                        if (e.key === "ArrowUp") step(e, -1);
                      }}
                    >
                      <ProviderLogo
                        name={o.provider}
                        label={labelOf(o.provider)}
                        model={o.id}
                        size={20}
                      />
                      <span className="model-row-text">
                        <span className="model-row-name">{modelTitle(o.id)}</span>
                        <span className="model-row-id mono">
                          {typed ? `${labelOf(o.provider)} · ${o.id}` : o.id}
                        </span>
                      </span>
                      {on && <Check className="model-row-check" size={16} aria-hidden="true" />}
                    </button>
                  );
                })}
                {typed && !typedIsListed && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={picked?.provider === provider && picked?.model === typed}
                    data-model-row=""
                    className="model-row"
                    onClick={() => choose({ provider, id: typed })}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") step(e, 1);
                      if (e.key === "ArrowUp") step(e, -1);
                    }}
                  >
                    <ProviderLogo name={provider} label={labelOf(provider)} size={20} />
                    <span className="model-row-text">
                      <span className="model-row-name">
                        Use <span className="mono">{typed}</span>
                      </span>
                      <span className="model-row-id">From {labelOf(provider)}, as typed</span>
                    </span>
                    <CornerDownLeft className="model-row-check" size={14} aria-hidden="true" />
                  </button>
                )}
                {!typed && options.length === 0 && (
                  <p className="model-pop-empty subtle small">
                    {labelOf(provider)} lists no models. Type a model id above.
                  </p>
                )}
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
