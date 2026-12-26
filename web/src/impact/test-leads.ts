import type { ImpactSymbol, ImpactUse, ImpactView } from "../../../src/shared/index.js";

export type Lead = { path: string; matches: { symbol: ImpactSymbol; use: ImpactUse }[] };
const testFile = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:go|py)$|(?:^|\/)test_[^/]+\.py$)/i;
const safe = (path: string) =>
  !/[\\:\p{Cc}\p{Cf}]/u.test(path) &&
  !path.split("/").some((s) => !s || s === "." || s === ".." || s.toLowerCase() === ".git");

// A name match is a place to look, not evidence that a test ran or will fail.
export function testLeads(symbols: ImpactSymbol[]): Lead[] {
  const files = new Map<string, Lead>();
  for (const symbol of symbols) {
    if (!safe(symbol.path)) continue;
    const seen = new Set<string>();
    for (const use of symbol.uses) {
      if (
        seen.has(use.path) ||
        !testFile.test(use.path) ||
        !safe(use.path) ||
        use.path === symbol.path
      )
        continue;
      seen.add(use.path);
      const file = files.get(use.path) ?? { path: use.path, matches: [] };
      file.matches.push({ symbol, use });
      files.set(use.path, file);
    }
  }
  return [...files.values()];
}

export function suggested(leads: Lead[], hidden: readonly string[]) {
  const pool = leads.filter((l) => !hidden.includes(l.path));
  const selected: (Lead & { additional: number })[] = [];
  const covered = new Set<string>();
  const score = (lead: Lead) =>
    lead.matches.reduce(
      (n, { symbol }) => n + (covered.has(symbol.path) ? 0 : symbol.change === "signature" ? 2 : 1),
      0,
    );
  while (pool.length && selected.length < 3) {
    let best = 0;
    for (let i = 1; i < pool.length; i++) {
      const a = pool[i],
        b = pool[best];
      if (!a || !b) continue;
      const delta = score(a) - score(b) || a.matches.length - b.matches.length;
      if (delta > 0 || (delta === 0 && a.path < b.path)) best = i;
    }
    const pick = pool.splice(best, 1)[0];
    if (!pick) break;
    const additional = new Set(
      pick.matches.map((m) => m.symbol.path).filter((p) => !covered.has(p)),
    ).size;
    selected.push({ ...pick, additional });
    for (const { symbol } of pick.matches) covered.add(symbol.path);
  }
  return selected;
}

export function evidenceState(view: ImpactView, head: string, base?: string) {
  const { pull, graph } = view;
  if (!pull || !graph || !head) return "off";
  if (head !== pull.head) return "head";
  if (!graph.current || graph.commit !== pull.base || (base !== undefined && base !== pull.base))
    return "base";
  if (pull.truncated) return "partial";
  return "ready";
}
