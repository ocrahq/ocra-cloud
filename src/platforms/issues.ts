import type { FindingIssueRequest } from "../shared/index.js";

// Opening an issue in a repository as the signed-in user: the platform
// checks their permission, and its refusal is answered as one.

export interface RepoIssues {
  /** The new issue's number; `refused` for a 4xx but 429, null when the platform was not reached. */
  open(
    token: string,
    fullName: string,
    issue: FindingIssueRequest,
  ): Promise<{ number: number } | "refused" | null>;
  /**
   * The newest issue of that title opened since `since`; `none` when the
   * repository has none, null when the platform did not say.
   */
  find(
    token: string,
    fullName: string,
    title: string,
    since: Date,
  ): Promise<{ number: number } | "none" | null>;
  /** The issue's page on the platform. */
  pageUrl(fullName: string, number: number): string;
}

/** One page of the newest issues is where a retry looks for the one it may have opened. */
export const ISSUES_LOOKED_AT = 100;
export const MAX_ISSUES_BYTES = 8 * 1024 * 1024;

/** The first listed issue of that title, by the number at `key`; the list is newest first. */
export function issueTitled(
  listed: { status: number; body: Record<string, unknown>[] | null } | null,
  title: string,
  key: "number" | "iid",
  since: Date,
): { number: number } | "none" | null {
  if (listed?.status !== 200 || !Array.isArray(listed.body)) return null;
  for (const issue of listed.body) {
    const number = issue[key];
    const created = typeof issue.created_at === "string" ? Date.parse(issue.created_at) : NaN;
    if (issue.title !== title || issue.pull_request || !(created >= since.getTime())) continue;
    if (typeof number === "number" && Number.isSafeInteger(number) && number > 0) return { number };
  }
  return "none";
}

/** What a create answered, by the number at `key`: a positive integer, or not reached. */
export function openedIssue(
  sent: { status: number; body: Record<string, unknown> | null } | null,
  key: "number" | "iid",
): { number: number } | "refused" | null {
  if (!sent) return null;
  if (sent.status >= 400 && sent.status < 500 && sent.status !== 429) return "refused";
  if (sent.status < 200 || sent.status >= 300) return null;
  const number = sent.body?.[key];
  return typeof number === "number" && Number.isSafeInteger(number) && number > 0
    ? { number }
    : null;
}
