import {
  MODEL_TIERS,
  type ModelChains,
  preferencesUpdateSchema,
} from "@open-cr-agent/cloud-contract";
import type { AppBindings } from "./bindings.js";
import { type Catalog, catalogOf } from "./catalog.js";
import { chatRoute } from "./providers.js";
import { parseModelId } from "./shared/index.js";

/**
 * DEFAULT_MODELS: the models an account starts with until it saves its own,
 * as a self-hosted server sets them for everyone (a company's own models).
 * Checked as a save is; throws naming what is wrong, so a server with a
 * broken setting does not start. A review fails on a tier it has no model
 * for, so a tier left out takes the next stronger named tier's models, else
 * the next weaker's.
 */
export function startingModels(env: AppBindings): ModelChains {
  const raw = env.DEFAULT_MODELS;
  if (!raw?.trim()) return {};
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("DEFAULT_MODELS is not JSON");
  }
  const parsed = preferencesBody(catalogOf(env)).safeParse({ models: json });
  if (!parsed.success) {
    const where = parsed.error.issues.map((i) => `${i.path.slice(1).join(".")}: ${i.message}`);
    throw new Error(`DEFAULT_MODELS cannot be served (${where.join("; ")})`);
  }
  return everyTier(parsed.data.models ?? {});
}

function everyTier(chains: ModelChains): ModelChains {
  const filled: ModelChains = {};
  for (const [index, tier] of MODEL_TIERS.entries()) {
    const nearest = [
      tier,
      ...MODEL_TIERS.slice(0, index).reverse(),
      ...MODEL_TIERS.slice(index + 1),
    ];
    const chain = nearest.map((named) => chains[named]).find((models) => models?.length);
    if (chain) filled[tier] = chain;
  }
  return filled;
}

/**
 * The provider of an ocra-<provider>/<model> name the gateway has a chat
 * route for: the CLI can use no other (audit K-models). The contract checks
 * the name's form; only the server knows the routes.
 */
function chatModel(catalog: Catalog, model: string): boolean {
  const ref = parseModelId(model);
  return ref !== null && chatRoute(catalog.get(ref.provider)) !== undefined;
}

/** PUT /api/preferences and a restored version: the contract's shape, and models the gateway can serve. */
export const preferencesBody = (catalog: Catalog) =>
  preferencesUpdateSchema.superRefine((body, ctx) => {
    const chains: [PropertyKey[], readonly string[] | undefined][] = [
      ...Object.entries(body.models ?? {}).map(
        ([tier, chain]) => [["models", tier], chain] as [PropertyKey[], string[]],
      ),
      ...Object.entries(body.agents?.reviewers ?? {}).map(
        ([id, r]) =>
          [["agents", "reviewers", id, "models"], r?.models] as [PropertyKey[], string[]],
      ),
      ...Object.entries(body.agents?.roles ?? {}).map(
        ([role, r]) =>
          [["agents", "roles", role, "models"], r?.models] as [PropertyKey[], string[]],
      ),
    ];
    for (const [path, chain] of chains) {
      for (const [i, model] of (chain ?? []).entries()) {
        if (!chatModel(catalog, model)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, i],
            message: "the gateway has no chat completions or Messages route for this provider",
          });
        }
      }
    }
  });
