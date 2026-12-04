import { gitlabHeaders } from "./gitlab-changes.js";
import { platformJson, platformSend } from "./http.js";
import {
  ISSUES_LOOKED_AT,
  issueTitled,
  MAX_ISSUES_BYTES,
  openedIssue,
  type RepoIssues,
} from "./issues.js";

export function gitlabIssues(origin: string): RepoIssues {
  return {
    async open(token, fullName, issue) {
      const sent = await platformSend<Record<string, unknown>>(
        `${origin}/api/v4/projects/${encodeURIComponent(fullName)}/issues`,
        {
          method: "POST",
          headers: { ...gitlabHeaders(token), "content-type": "application/json" },
          body: JSON.stringify({ title: issue.title, description: issue.body }),
        },
      );
      return openedIssue(sent, "iid");
    },
    async find(token, fullName, title, since) {
      const query = new URLSearchParams({
        search: title,
        in: "title",
        created_after: since.toISOString(),
        order_by: "created_at",
        sort: "desc",
        per_page: String(ISSUES_LOOKED_AT),
      });
      const listed = await platformJson<Record<string, unknown>[]>(
        `${origin}/api/v4/projects/${encodeURIComponent(fullName)}/issues?${query}`,
        { headers: gitlabHeaders(token) },
        MAX_ISSUES_BYTES,
      );
      return issueTitled(listed, title, "iid", since);
    },
    pageUrl: (fullName, number) =>
      `${origin}/${fullName.split("/").map(encodeURIComponent).join("/")}/-/issues/${number}`,
  };
}
