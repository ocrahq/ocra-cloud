/** What a host that runs reviews itself gives the API (ADR-0046). */
export type AutoReviewService = {
  /** Wakes the review runner after a job is queued. */
  kick: () => void;
  /** Whether jobs wait for a remote runner to ask for them (./runner-api.ts). */
  remote?: true;
  /** Evaluates a pull request's pre-merge checks and posts them as the bot, after the answer. */
  checkPull?: (accountId: string, reviewRepoId: string, number: number) => void;
  /** The GitHub App the checks are posted as, whose re-runs of them are taken (src/merge-checks/rerun.ts). */
  githubAppId?: string;
};
