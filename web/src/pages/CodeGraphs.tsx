import Network from "lucide-react/icons/network";
import { useState } from "react";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import type { CodePlatformKind, GraphPolicy, GraphRepoView } from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { useCached } from "../cache.js";
import { graphPath } from "../code-graph/place.js";
import { ago, bytes, count } from "../format.js";
import { AddGlyph } from "../glyphs.js";
import { platformOn } from "../platform-names.js";
import { type RepoPick, RepoPicker } from "../repo-picker.js";
import { Link } from "../router.js";
import { RowMenu } from "../row-menu.js";
import { StackTable } from "../stack-table.js";
import { useToast } from "../toast.js";
import { EmptyState, LoadError, Loading, PageHead, useAction, usePoll } from "../ui.js";

type Repos = { repos: GraphRepoView[] };
type Added = { repo: GraphRepoView; webhook: { url: string; secret?: string } };
type Hook = { fullName: string; url: string; secret?: string };
type Rebuilt = { queued: boolean; repo: GraphRepoView };

const POLL_MS = 4000;

// The runner's failure codes (src/graph/runner.ts), in words.
const FAILURES: Record<string, string> = {
  repo_gone: "The repository was removed.",
  platform_gone: "This server no longer connects to that platform.",
  unlinked: "Your account is no longer connected to the platform; sign in again.",
  no_bot: "ocra's app is not installed on the repository, so it cannot be cloned.",
  tree_unreadable: "The platform did not return the commit's files.",
  clone_failed: "The repository could not be cloned.",
  too_large: "The graph is larger than this server keeps.",
  build_failed: "The graph could not be built, or not within its time limit.",
};
const failure = (code: string) => FAILURES[code] ?? "The build failed.";

const building = (r: GraphRepoView) =>
  r.latest?.state === "queued" || r.latest?.state === "running";

export function CodeGraphs(props: { policy: GraphPolicy; platforms: readonly CodePlatformKind[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHead
        title="Code graphs"
        sub="A map of each repository's symbols and where they are used, kept for its default branch and updated on every push. Reviews read it to follow a change to its callers. Names and line numbers only, never code."
        actions={
          props.policy !== "off" && (
            <Button onClick={() => setAdding(true)}>
              <AddGlyph size={14} /> Add repositories
            </Button>
          )
        }
      />
      {props.policy === "off" ? (
        <div className="section card">
          <EmptyState icon={Network} title="This server keeps no code graphs">
            Its administrator turned them off (CODE_GRAPH=off). Reviews still run, reading only the
            changed files.
          </EmptyState>
        </div>
      ) : (
        <GraphRepos
          policy={props.policy}
          platforms={props.platforms}
          adding={adding}
          startAdding={() => setAdding(true)}
          stopAdding={() => setAdding(false)}
        />
      )}
    </>
  );
}

function GraphRepos(props: {
  policy: Exclude<GraphPolicy, "off">;
  platforms: readonly CodePlatformKind[];
  adding: boolean;
  startAdding: () => void;
  stopAdding: () => void;
}) {
  const { data, error, reload, change } = useCached("/graphs/repos", () =>
    api<Repos>("/graphs/repos"),
  );
  const [hooks, setHooks] = useState<Hook[]>([]);
  const active = data?.repos.some(building) ?? false;
  usePoll(active, reload, POLL_MS);

  const put = (repo: GraphRepoView) =>
    change((d) => ({
      repos: d.repos.some((r) => r.id === repo.id)
        ? d.repos.map((r) => (r.id === repo.id ? repo : r))
        : [...d.repos, repo],
    }));

  return (
    <>
      {props.adding && (
        <AddGraphs
          platforms={props.platforms}
          policy={props.policy}
          taken={data?.repos ?? []}
          onClose={props.stopAdding}
          added={(answer) => {
            put(answer.repo);
            const { webhook } = answer;
            if (webhook.secret)
              setHooks((h) => [...h, { fullName: answer.repo.fullName, ...webhook }]);
          }}
        />
      )}
      {hooks.length > 0 && <WebhookNote hooks={hooks} close={() => setHooks([])} />}
      {error && !data ? (
        <LoadError what="your code graphs" error={error} retry={reload} />
      ) : !data ? (
        <Loading what="code graphs" />
      ) : data.repos.length === 0 ? (
        <div className="section card">
          <EmptyState
            icon={Network}
            title="No code graphs yet"
            action={<Button onClick={props.startAdding}>Add repositories</Button>}
          >
            A repository's first graph builds from its default branch.
          </EmptyState>
        </div>
      ) : (
        <div className="section card">
          <StackTable>
            <table>
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>Status</th>
                  <th>Graph</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.repos.map((r) => (
                  <GraphRow key={r.id} repo={r} put={put} change={change} />
                ))}
              </tbody>
            </table>
          </StackTable>
        </div>
      )}
    </>
  );
}

function AddGraphs(props: {
  policy: Exclude<GraphPolicy, "off">;
  platforms: readonly CodePlatformKind[];
  taken: readonly GraphRepoView[];
  onClose: () => void;
  added: (a: Added) => void;
}) {
  const [consent, setConsent] = useState(false);
  const add = useAction(async (picks: RepoPick[]) => {
    // One after another, so a failure says which repository it stopped at.
    for (const { platform, fullName } of picks) {
      props.added(
        await api<Added>("/graphs/repos", {
          method: "POST",
          body: JSON.stringify({
            platform,
            fullName,
            ...(props.policy === "opt-in" ? { consent } : {}),
          }),
        }),
      );
    }
    return true;
  });
  return (
    <RepoPicker
      platforms={props.platforms}
      taken={props.taken}
      busy={add.busy}
      error={add.error ? `Could not add it: ${why(add.error)}.` : null}
      ready={props.policy === "keep" || consent}
      options={
        props.policy === "opt-in" && (
          <label className="check small">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I own these repositories and agree that the server keeps their code graphs.
          </label>
        )
      }
      onClose={props.onClose}
      onAdd={async (picks) => {
        if (await add.run(picks)) props.onClose();
      }}
    />
  );
}

function WebhookNote(props: { hooks: Hook[]; close: () => void }) {
  return (
    <div className="section card card-pad stack" role="status">
      <div className="strong">Add a webhook to each GitLab project</div>
      <p className="muted small m-0">
        Under Settings, Webhooks, for push events. Each secret token is shown only now.
      </p>
      {props.hooks.map((h) => (
        <dl key={h.fullName} className="graph-hook mono small">
          <dt>Project</dt>
          <dd>{h.fullName}</dd>
          <dt>URL</dt>
          <dd>{h.url}</dd>
          <dt>Secret token</dt>
          <dd>{h.secret}</dd>
        </dl>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" onClick={props.close}>
          Done
        </Button>
      </div>
    </div>
  );
}

type Change = (edit: (d: Repos) => Repos) => () => void;

function GraphRow(props: { repo: GraphRepoView; put: (r: GraphRepoView) => void; change: Change }) {
  const { repo } = props;
  const toast = useToast();
  const [confirm, setConfirm] = useState<"" | "purge" | "remove">("");
  const rebuild = useAction(() =>
    api<Rebuilt>(`/graphs/repos/${repo.id}/builds`, { method: "POST" }),
  );
  const purge = useAction(() =>
    api<{ removed: number }>(`/graphs/repos/${repo.id}/graphs`, { method: "DELETE" }),
  );
  const remove = useAction(() => api(`/graphs/repos/${repo.id}`, { method: "DELETE" }));
  const busy = rebuild.busy || purge.busy || remove.busy;
  const failed = rebuild.error ?? purge.error ?? remove.error;

  const optimistic = async (edit: (d: Repos) => Repos, run: () => Promise<unknown>) => {
    setConfirm("");
    const undo = props.change(edit);
    if ((await run()) === undefined) undo();
  };
  const onRebuild = async () => {
    const answer = await rebuild.run();
    if (!answer) return;
    props.put(answer.repo);
    if (!answer.queued) toast("A build of the newest commit is already on its way.");
  };
  const onPurge = () =>
    optimistic(
      (d) => ({ repos: d.repos.map((r) => (r.id === repo.id ? { ...r, latest: null } : r)) }),
      purge.run,
    );
  const onRemove = () =>
    optimistic((d) => ({ repos: d.repos.filter((r) => r.id !== repo.id) }), remove.run);

  const latest = repo.latest;
  return (
    <tr>
      <td>
        <div className="strong">
          {latest ? (
            <Link className="name-link" to={graphPath(repo.id)}>
              {repo.fullName}
            </Link>
          ) : (
            repo.fullName
          )}
        </div>
        <div className="subtle small">
          {platformOn(repo.platform, repo.host)} · {repo.branch}
        </div>
      </td>
      <td>
        <BuildState repo={repo} />
        {failed ? (
          <div className="error small" role="alert">
            {why(failed)}
          </div>
        ) : null}
      </td>
      <td>
        {latest ? (
          <>
            <div className="mono">{latest.commit.slice(0, 7)}</div>
            <div className="subtle small">
              {[
                latest.files != null && count(latest.files, "file"),
                latest.bytes != null && bytes(latest.bytes),
                latest.finishedAt && ago(latest.finishedAt),
              ]
                .filter(Boolean)
                .join(" · ") || "Not built yet"}
            </div>
          </>
        ) : (
          <span className="muted">None kept</span>
        )}
      </td>
      <td>
        <div className="row-actions">
          {confirm ? (
            <>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={confirm === "purge" ? onPurge : onRemove}
              >
                {confirm === "purge" ? "Delete graphs" : "Stop keeping"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setConfirm("")}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || building(repo)}
                onClick={onRebuild}
              >
                {rebuild.busy ? "Queuing…" : "Rebuild"}
              </Button>
              <RowMenu
                label={`Actions for ${repo.fullName}`}
                actions={[
                  {
                    label: "Purge",
                    run: () => setConfirm("purge"),
                    disabled: busy || !latest || building(repo),
                    destructive: true,
                  },
                  {
                    label: "Remove",
                    run: () => setConfirm("remove"),
                    disabled: busy,
                    destructive: true,
                  },
                ]}
              />
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

function BuildState(props: { repo: GraphRepoView }) {
  const latest = props.repo.latest;
  if (!latest) return <Status tone="quiet">No graph</Status>;
  switch (latest.state) {
    case "done":
      return latest.truncated ? (
        <Status tone="warn" title="The platform listed only part of the repository">
          Partial
        </Status>
      ) : (
        <Status tone="ok">Built</Status>
      );
    case "running":
      return <Status tone="run">Building</Status>;
    case "queued":
      return (
        <Status tone="quiet" title={latest.error ? failure(latest.error) : undefined}>
          {latest.error ? "Retrying" : "Queued"}
        </Status>
      );
    case "failed":
      return (
        <>
          <Status tone="err">Failed</Status>
          {latest.error && <div className="subtle small">{failure(latest.error)}</div>}
        </>
      );
    case "superseded":
      return <Status tone="quiet">Superseded</Status>;
  }
}
