import { modelEndpoints } from "./model-endpoints.js";
import { type Provider, providers } from "./providers.js";

// The providers this deployment forwards to: the built-in ones, unless
// BUILTIN_PROVIDERS is off (a network that must not reach public model
// APIs), and the server's own MODEL_ENDPOINTS. A name it does not hold is
// refused everywhere a provider is named.

export type CatalogSettings = { MODEL_ENDPOINTS?: string; BUILTIN_PROVIDERS?: string };

export type Catalog = {
  get(name: string): Provider | undefined;
  readonly entries: readonly (readonly [string, Provider])[];
};

const BUILT_IN = new Set(Object.keys(providers));

/** Whether BUILTIN_PROVIDERS keeps the built-in providers: on unless it says off. */
function builtInsOn(value: string | undefined): boolean {
  if (value === undefined || value === "" || value === "on") return true;
  if (value === "off") return false;
  throw new Error(`BUILTIN_PROVIDERS must be on or off, not ${value}`);
}

function build(env: CatalogSettings): Catalog {
  const own = modelEndpoints(env.MODEL_ENDPOINTS, BUILT_IN);
  const entries = [
    ...(builtInsOn(env.BUILTIN_PROVIDERS) ? Object.entries(providers) : []),
    ...own.entries(),
  ] as const;
  const byName = new Map<string, Provider>(entries);
  return { get: (name) => byName.get(name), entries };
}

// Settings change only with a restart or a deploy; the last one built is kept.
let cached: { key: string; catalog: Catalog } | undefined;

/** The deployment's providers; throws when MODEL_ENDPOINTS or BUILTIN_PROVIDERS is malformed. */
export function catalogOf(env: CatalogSettings): Catalog {
  const key = `${env.BUILTIN_PROVIDERS ?? ""}\0${env.MODEL_ENDPOINTS ?? ""}`;
  if (cached?.key !== key) cached = { key, catalog: build(env) };
  return cached.catalog;
}
