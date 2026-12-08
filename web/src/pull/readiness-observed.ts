import {
  type CodePlatformKind,
  type PullItem,
  type PullReadinessView,
  pullStanding,
} from "../../../src/shared/index.js";

const MAX_AGE = 5 * 60_000;
const MAX_PULLS = 200;
const observations = new Map<string, { view: PullReadinessView; askedAt: number }>();

const keyOf = (platform: CodePlatformKind, repo: string, number: number) =>
  JSON.stringify([platform, repo.toLowerCase(), number]);

export function rememberReadiness(view: PullReadinessView, askedAt: number) {
  const key = keyOf(view.platform, view.repo, view.number);
  if ((observations.get(key)?.askedAt ?? 0) > askedAt) return;
  observations.delete(key);
  observations.set(key, { view, askedAt });
  if (observations.size > MAX_PULLS) {
    const oldest = observations.keys().next();
    if (!oldest.done) observations.delete(oldest.value);
  }
}

export const forgetReadiness = () => observations.clear();

/** Uses a recently opened pull's readiness until the listing sees a newer head or change. */
export function withReadiness(
  pull: PullItem,
  platform: CodePlatformKind,
  changedAt: string | null | undefined,
): PullItem | null {
  const kept = observations.get(keyOf(platform, pull.repo, pull.number));
  if (!kept || kept.view.head !== pull.head || Date.now() - kept.askedAt > MAX_AGE) return pull;
  if (
    Date.parse(pull.updatedAt) > kept.askedAt ||
    (changedAt && Date.parse(changedAt) > kept.askedAt)
  )
    return pull;
  if (pull.state === "merged") return pull;
  if (kept.view.state === "closed") return null;
  if (kept.view.state === "merged")
    return { ...pull, state: "merged", standing: { stage: "merged", reason: null } };
  const draft = kept.view.items.some((i) => i.kind === "draft" && i.state === "unmet");
  const current = { ...pull, draft };
  const { stage, reason } = pull.standing;
  if (stage === "fixing" || reason === "fix_failed" || reason === "fix_capped") return current;
  return { ...current, standing: pullStanding(current, null, kept.view) };
}
