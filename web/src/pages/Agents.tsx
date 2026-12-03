import KeyRound from "lucide-react/icons/key-round";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  type AgentRole,
  BUILT_IN_REVIEWERS,
  chatPath,
  effortLevels,
  formatModelId,
  ROLES,
} from "../../../src/shared/index.js";
import { loadKeys } from "../account-keys.js";
import { TIER_IDS } from "../agent-prefs.js";
import { api, type ProviderInfo } from "../api.js";
import {
  type AgentPrefs,
  type Effort,
  type Prefs,
  PrefsPending,
  type Tier,
  usePrefs,
} from "../prefs.js";
import { Link } from "../router.js";
import { StackTable } from "../stack-table.js";
import { usePageTitle } from "../title.js";
import { reviewerLabel } from "../trace/model.js";
import { EmptyState, PageHead, Seg, useLoad, useProviders } from "../ui.js";
import {
  type Chain,
  ChainEditor,
  EffortSelect,
  type ModelInfo,
  ModelLists,
  split,
} from "./model-chain.js";
import { TierDefaults } from "./TierDefaults.js";

// The runtime, the tier defaults and each agent's model and reasoning effort
// (ADR-0025). The CLI layers these under a repository's own configuration.

/**
 * The models of each provider with a key, asked for once per provider: each
 * request reaches the provider's own API with the account's key.
 */
function useModelInfo(providers: string[]) {
  const [info, setInfo] = useState<Record<string, ModelInfo[]>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const p of providers) {
      if (asked.current.has(p)) continue;
      asked.current.add(p);
      api<{ models: ModelInfo[] }>(`/keys/${p}/models`).then(
        (r) => setInfo((cur) => ({ ...cur, [p]: r.models })),
        () => setInfo((cur) => ({ ...cur, [p]: [] })),
      );
    }
  }, [providers]);
  return info;
}

export function Agents() {
  // Its old address, /models, has no tab of its own to be named by.
  usePageTitle("Agents & models");
  const providers = useProviders();
  const { data: keys } = useLoad(loadKeys);
  const { draft, setDraft } = usePrefs();

  const usable = useMemo(() => {
    const have = new Set((keys?.keys ?? []).map((k) => k.provider));
    return (providers ?? []).filter((p) => have.has(p.name) && chatPath(p.paths) !== undefined);
  }, [providers, keys]);
  const names = useMemo(() => usable.map((p) => p.name), [usable]);
  const info = useModelInfo(names);

  const effortsOf = (model: string | undefined): Effort[] => {
    if (!model) return [];
    const { provider, model: id } = split(model);
    // The provider's own list (with OpenRouter's live data) first, then the shared table.
    return info[provider]?.find((m) => m.id === id)?.efforts ?? effortLevels(id);
  };

  if (keys && usable.length === 0) {
    return (
      <>
        <PageHead title="Agents & models" />
        <div className="card">
          <EmptyState
            icon={KeyRound}
            title="Add a provider key first"
            action={<Button render={<Link to="/keys" />}>Add a key</Button>}
          >
            Agents run on your own keys. Add a key from a provider the gateway can hold a
            conversation with.
          </EmptyState>
        </div>
      </>
    );
  }
  if (!draft)
    return (
      <>
        <PageHead title="Agents & models" />
        <PrefsPending />
      </>
    );

  // Every write starts from the latest draft, never this render's copy, so
  // two writes before a render cannot drop one (the W1 bug class).
  const set = (change: (prev: Prefs) => Prefs) => setDraft(change);
  const setAgents = (change: (prev: AgentPrefs) => AgentPrefs) =>
    set((prev) => ({ ...prev, agents: change(prev.agents) }));
  const tierEffort = (t: Tier) => draft.agents.effort?.[t];
  const needsDirect = draft.runtime !== "direct" ? messagesOnly(draft, usable) : [];
  return (
    <>
      <PageHead
        title="Agents & models"
        sub="Defaults for ocra review when you are signed in. A repository's .ocra/config.json wins where it sets the same thing."
      />

      <div className="card card-pad">
        <div className="card-row">
          <div>
            <div className="semibold">Runtime</div>
            <div className="subtle small">
              Direct calls the models itself and applies reasoning effort; OpenCode runs each agent
              in OpenCode (effort not applied yet).
            </div>
          </div>
          <Seg
            label="Runtime"
            value={draft.runtime ?? "default"}
            options={[
              { value: "default", label: "Repository default" },
              { value: "direct", label: "Direct" },
              { value: "opencode", label: "OpenCode" },
            ]}
            onChange={(v) =>
              set((prev) => ({
                ...prev,
                runtime: v === "default" ? null : (v as "direct" | "opencode"),
              }))
            }
          />
        </div>
        {needsDirect.length > 0 && (
          <p className="note small center mb-0" role="status">
            <span className="grow">
              {needsDirect.join(", ")} {needsDirect.length === 1 ? "speaks" : "speak"} only the
              Messages protocol, which the Direct runtime handles and OpenCode does not.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => set((prev) => ({ ...prev, runtime: "direct" }))}
            >
              Use Direct
            </Button>
          </p>
        )}
      </div>

      <TierDefaults
        tiers={TIER_IDS}
        usable={usable}
        value={(t) => ({ chain: draft.models[t] ?? [], effort: tierEffort(t) })}
        effortsOf={effortsOf}
        onChange={(t, next) =>
          set((prev) => ({
            ...prev,
            models: { ...prev.models, [t]: next.chain },
            agents: { ...prev.agents, effort: { ...prev.agents.effort, [t]: next.effort } },
          }))
        }
      />

      <div className="section card">
        <div className="card-head">
          <h2>Agents</h2>
          <span className="subtle small">
            The verifier and judge never inherit a reviewer's model.
          </span>
        </div>
        <StackTable>
          <table>
            <thead>
              <tr>
                <th>Agent</th>
                <th>On</th>
                <th>Model</th>
                <th>Effort</th>
              </tr>
            </thead>
            <tbody>
              {[
                ...BUILT_IN_REVIEWERS.map((r) => ({ ...r, role: false })),
                ...ROLES.map((r) => ({ ...r, role: true })),
              ].map((a) => {
                const own = a.role
                  ? draft.agents.roles?.[a.id as AgentRole]
                  : draft.agents.reviewers?.[a.id];
                // An undefined field is removed: the agent inherits it again.
                const update = (patch: {
                  enabled?: boolean | undefined;
                  models?: Chain | undefined;
                  effort?: Effort | undefined;
                }) =>
                  setAgents((prev) => {
                    const mine = a.role ? prev.roles?.[a.id as AgentRole] : prev.reviewers?.[a.id];
                    const merged = { ...mine, ...patch };
                    for (const k of Object.keys(merged) as (keyof typeof merged)[])
                      if (merged[k] === undefined) delete merged[k];
                    const next = merged as NonNullable<typeof mine>;
                    return a.role
                      ? { ...prev, roles: { ...prev.roles, [a.id]: next } }
                      : { ...prev, reviewers: { ...prev.reviewers, [a.id]: next } };
                  });
                const model = own?.models?.[0] ?? draft.models[a.tier]?.[0];
                const enabled = a.role
                  ? true
                  : (own as { enabled?: boolean } | undefined)?.enabled !== false;
                return (
                  <tr key={a.id} className={enabled ? undefined : "agent-off"}>
                    <td className="text">
                      <div className="strong">{reviewerLabel(a.id)}</div>
                      <div className="subtle small">{a.hint}</div>
                    </td>
                    <td>
                      {a.role ? (
                        <span className="subtle small">always</span>
                      ) : (
                        <Switch
                          aria-label={`${a.id} on`}
                          checked={enabled}
                          onCheckedChange={() => update({ enabled: enabled ? false : undefined })}
                        />
                      )}
                    </td>
                    <td className="chain-cell">
                      {own?.models ? (
                        <ChainEditor
                          chain={own.models}
                          usable={usable}
                          onChange={(c) => update({ models: c.length ? c : undefined })}
                        />
                      ) : (
                        <div className="agent-inherit small">
                          <span className="subtle">
                            {draft.models[a.tier]?.[0]
                              ? `${split(draft.models[a.tier]?.[0] ?? "").model} · ${a.tier} tier`
                              : `${a.tier} tier (repository)`}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              update({
                                models: [
                                  draft.models[a.tier]?.[0] ?? formatModelId(usable[0]?.name ?? ""),
                                ],
                              })
                            }
                          >
                            Override
                          </Button>
                        </div>
                      )}
                    </td>
                    <td>
                      <EffortSelect
                        value={own?.effort}
                        inherit={tierEffort(a.tier)}
                        levels={effortsOf(model)}
                        onChange={(e) => update({ effort: e })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </StackTable>
      </div>
      <ModelLists usable={usable} info={info} />
      <p className="subtle small footnote">
        Plugin reviewers can be set in the repository's configuration. Effort levels shown are the
        ones the model is known to take; a level a provider refuses is dropped for that run with a
        warning, never failing the review.
      </p>
    </>
  );
}

/** The chosen providers that only the Direct runtime can call, by label. */
function messagesOnly(p: Prefs, usable: ProviderInfo[]): string[] {
  const chains = [
    ...Object.values(p.models),
    ...Object.values(p.agents.reviewers ?? {}).map((r) => r?.models),
    ...Object.values(p.agents.roles ?? {}).map((r) => r?.models),
  ];
  const chosen = new Set(chains.flatMap((c) => c ?? []).map((m) => split(m).provider));
  return usable
    .filter((u) => chosen.has(u.name) && chatPath(u.paths)?.wire === "anthropic")
    .map((u) => u.label);
}
