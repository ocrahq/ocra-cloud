import { useEffect, useId, useState } from "react";
import { Switch } from "@/components/ui/switch";
import type { AutoReviewRepoView } from "../../../src/shared/index.js";
import { ApiError, api } from "../api.js";
import { prioritySettings } from "../impact/priority.js";
import { Link } from "../router.js";
import { ActionError, useAction } from "../ui.js";

type Priority = Required<Pick<AutoReviewRepoView, "firstPass">>;

export function RepoPriority({ r, onChanged }: { r: AutoReviewRepoView; onChanged: () => void }) {
  const [on, setOn] = useState(r.firstPass === true);
  const description = useId();
  // Reloading the account after sharing was revoked can clear a repository's opt-in.
  useEffect(() => setOn(r.firstPass === true), [r.firstPass]);
  const save = useAction((firstPass: boolean) =>
    api<Priority>(`/auto-review/repos/${encodeURIComponent(r.id)}/first-pass`, {
      method: "PUT",
      body: JSON.stringify({ firstPass }),
    }),
  );
  const change = async (next: boolean) => {
    const saved = await save.run(next);
    if (!saved) return;
    setOn(saved.firstPass);
    onChanged();
  };
  return (
    <section className="repo-token stack" aria-label={`Initial review priority in ${r.fullName}`}>
      <div className="strong">Initial review priority</div>
      <div className="with-mark restack-switch">
        <Switch
          aria-label={`Use confirmed test evidence in ${r.fullName}`}
          aria-describedby={description}
          checked={on}
          disabled={save.busy}
          onCheckedChange={change}
        />
        <span>Use confirmed test evidence to put one review task first</span>
      </div>
      <p id={description} className="muted small m-0">
        Requires findings sharing and an updated runner. Before scheduling, the runner sends
        candidate test paths, references and revisions to Cloud. A matching import or rule and
        confirmations in two earlier PRs can move an existing task to the front. The task limit
        stays the same. Sensitive changes keep their planned order. Turning this off keeps earlier
        records.
      </p>
      {save.error instanceof ApiError && save.error.status === 403 && !on ? (
        <p role="alert" className="error m-0">
          Enable findings sharing in <Link to={prioritySettings}>Settings</Link>, then try again.
        </p>
      ) : save.error !== null ? (
        <ActionError what="change initial review priority" error={save.error} />
      ) : null}
    </section>
  );
}
