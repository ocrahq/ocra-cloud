import { githubHeaders, githubRepoPath } from "./github-changes.js";
import type { GithubHost } from "./github-host.js";
import { platformJson, platformSend } from "./http.js";
import {
  ISSUES_LOOKED_AT,
  issueTitled,
  MAX_ISSUES_BYTES,
  openedIssue,
  type RepoIssues,
} from "./issues.js";

export function githubIssues(host: GithubHost): RepoIssues {
  return {
    async open(token, fullName, issue) {
      const sent = await platformSend<Record<string, unknown>>(
        `${host.api}/repos/${githubRepoPath(fullName)}/issues`,
        {
          method: "POST",
          headers: { ...githubHeaders(token), "content-type": "application/json" },
          body: JSON.stringify({ title: issue.title, body: issue.body }),
        },
      );
      return openedIssue(sent, "number");
    },
    async find(token, fullName, title, since) {
      const query = new URLSearchParams({
        state: "all",
        since: since.toISOString(),
        sort: "created",
        direction: "desc",
        per_page: String(ISSUES_LOOKED_AT),
      });
      const listed = await platformJson<Record<string, unknown>[]>(
        `${host.api}/repos/${githubRepoPath(fullName)}/issues?${query}`,
        { headers: githubHeaders(token) },
        MAX_ISSUES_BYTES,
      );
      return issueTitled(listed, title, "number", since);
    },
    pageUrl: (fullName, number) => `${host.url}/${githubRepoPath(fullName)}/issues/${number}`,
  };
}
