import FolderGit2 from "lucide-react/icons/folder-git-2";
import X from "lucide-react/icons/x";
import { Fragment, useState } from "react";
import { Status, type StatusTone } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  type AutoReviewRepoView,
  type CodePlatformKind,
  DAILY_LIMIT_WAIT,
  REPO_CONFIG_IGNORED,
} from "../../../src/shared/index.js";
import { api } from "../api.js";
import { AccessToken } from "../auto-review/access-token.js";
import { type Added, AddRepos } from "../auto-review/add-repos.js";
import { AutoEnroll, GroupEnroll } from "../auto-review/auto-enroll.js";
import { AutomaticSwitch } from "../auto-review/automatic-switch.js";
import { DepthMenu } from "../auto-review/depth-menu.js";
import { type Enrolled, EnrollResults } from "../auto-review/enroll-results.js";
import { Hook } from "../auto-review/hook-card.js";
import { jobError, pausedWhy } from "../auto-review/job-error.js";
import { LimitReachedNotice } from "../auto-review/limit-reached.js";
import { NoKeyNotice } from "../auto-review/no-key.js";
import { RepoMend } from "../auto-review/repo-mend.js";
import { RepoPriority } from "../auto-review/repo-priority.js";
import { RepoRestack } from "../auto-review/repo-restack.js";
import { RepoWebhook } from "../auto-review/repo-webhook.js";
import { RunnerStatus } from "../auto-review/runner-status.js";
import { useRead } from "../cache.js";
import { NextSetupStep } from "../first-run/step-action.js";
import { ago } from "../format.js";
import { AddGlyph } from "../glyphs.js";
import { IconButton } from "../icon-button.js";
import { RepoChecks } from "../merge-checks/repo-checks.js";
import { PlatformMark } from "../platform-mark.js";
import { platformOn } from "../platform-names.js";
import { pullPath } from "../pull/path.js";
import { type ListedRepos, listedOn } from "../repo-picker.js";
import { ReviewTargetsCard } from "../review-targets/targets-card.js";
import { Link, searchParam } from "../router.js";
import { type RowAction, RowMenu } from "../row-menu.js";
import { LevelMenu } from "../ship/level-menu.js";
import { RepoShip } from "../ship/repo-ship.js";
import { useShip } from "../ship/state.js";
import { StackTable } from "../stack-table.js";
import { ActionError, EmptyState, LoadError, Loading, PageHead, useAction } from "../ui.js";

// The repositories whose pull requests this server reviews itself when they
// open or gain commits (ADR-0046), as the ocra bot. A GitLab hook's secret is
// shown once, when the repository is added.

type Repos = { repos: AutoReviewRepoView[] };
type Job = NonNullable<AutoReviewRepoView["latest"]>;
/** What a repository's row opens under itself. */
type Panel = "priority" | "checks" | "fixes" | "ship" | "restack" | "token" | "webhook";

const STATE: Record<Job["state"], { label: string; tone: StatusTone }> = {
  queued: { label: "Queued", tone: "run" },
  running: { label: "Reviewing", tone: "run" },
  done: { label: "Reviewed", tone: "ok" },
  failed: { label: "Failed", tone: "err" },
  superseded: { label: "Superseded", tone: "quiet" },
};

export function AutoReview(props: { platforms: readonly CodePlatformKind[] }) {
  const { data, error, reload } = useRead<Repos>("/auto-review/repos");
  const listed = useRead<ListedRepos>("/platforms/repos").data;
  // The setup step's link opens the picker with the page.
  const [adding, setAdding] = useState(() => searchParam("add") !== null);
  const [added, setAdded] = useState<Added[]>([]);
  const [enrolled, setEnrolled] = useState<Enrolled[] | null>(null);
  const full = (data?.repos.length ?? 0) >= 100;
  // Ship mode adds each repository's level and its Ship options in place of Classic's Fixes.
  const { ship } = useShip(true);
  const columns = ship ? 6 : 5;
  const [open, setOpen] = useState<{ id: string; panel: Panel } | null>(null);
  const shows = (id: string, panel: Panel) => open?.id === id && open.panel === panel;
  const toggle = (id: string, panel: Panel) => setOpen(shows(id, panel) ? null : { id, panel });
  const panelAction = (id: string, panel: Panel, name: string): RowAction => ({
    label: shows(id, panel) ? `Hide ${name.toLowerCase()}` : name,
    run: () => toggle(id, panel),
  });
  const remove = useAction((id: string) =>
    api(`/auto-review/repos/${encodeURIComponent(id)}`, { method: "DELETE" }),
  );
  const drop = async (id: string) => {
    if ((await remove.run(id)) === undefined) return;
    setAdded((a) => a.filter((x) => x.repo.id !== id));
    reload();
  };
  return (
    <>
      <PageHead
        title="Auto review"
        sub="This server reviews pull requests in these repositories as the ocra bot: any one when you ask on its page, and each one as it opens or gains commits once you switch Automatic on, which starts off. Their findings are kept here, to read on each pull request; Settings, Account & privacy turns that off."
        actions={
          <Button
            onClick={() => setAdding(true)}
            disabled={full}
            title={full ? "An account reviews at most 100 repositories" : undefined}
          >
            <AddGlyph size={14} /> Add repositories
          </Button>
        }
      />
      <RunnerStatus />
      <LimitReachedNotice />
      <NoKeyNotice />
      {adding && (
        <AddRepos
          platforms={props.platforms}
          enrolled={data?.repos ?? []}
          onClose={() => {
            setAdding(false);
            if (location.search) history.replaceState(null, "", location.pathname);
          }}
          onEnrolled={(results) => {
            setEnrolled(results);
            reload();
          }}
          onTyped={(a) => {
            // The App already sends this repository's events: nothing is left to do on GitHub.
            if (!(a.repo.platform === "github" && listedOn(listed, a.repo))) {
              setAdded((all) => [...all, a]);
            }
            reload();
          }}
        />
      )}
      {enrolled && (
        <EnrollResults
          results={enrolled}
          onDone={() => setEnrolled(null)}
          next={<NextSetupStep hosted after="enroll" />}
        />
      )}
      {added.map((a) => (
        <Hook
          key={a.repo.id}
          added={a}
          onDone={() => setAdded((all) => all.filter((x) => x !== a))}
        />
      ))}
      {remove.error !== null && <ActionError what="remove it" error={remove.error} />}
      {error && !data ? (
        <LoadError what="your repositories" error={error} retry={reload} />
      ) : !data ? (
        <Loading what="repositories" />
      ) : data.repos.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={FolderGit2}
            title="No repositories yet"
            action={
              <Button variant="outline" onClick={() => setAdding(true)}>
                Add repositories
              </Button>
            }
          >
            ocra reviews their pull requests when you ask, or each one as it opens.
          </EmptyState>
        </div>
      ) : (
        <div className="card">
          <StackTable>
            <table>
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>Automatic</th>
                  <th>Depth</th>
                  {ship && <th>Ship level</th>}
                  <th>Last review</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.repos.map((r) => (
                  <Fragment key={r.id}>
                    <tr {...(open?.id === r.id && { className: "is-open" })}>
                      <td className="text">
                        <div className="strong with-mark">
                          <PlatformMark platform={r.platform} size={14} />
                          {r.fullName}
                        </div>
                        <div className="subtle small">
                          {platformOn(r.platform, r.host)}
                          {r.firstPass && " · Initial review priority on"}
                          {r.accessTokenBot && ` · as ${r.accessTokenBot}`}
                        </div>
                        {r.paused && (
                          <div className="small repo-paused">
                            <Status tone="warn">Paused</Status>{" "}
                            <span className="subtle">{pausedWhy(r.paused)}</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <AutomaticSwitch r={r} />
                      </td>
                      <td>
                        <DepthMenu r={r} />
                      </td>
                      {ship && (
                        <td>
                          <LevelMenu r={r} onChanged={reload} />
                        </td>
                      )}
                      <td>
                        <LastJob r={r} />
                      </td>
                      <td className="num">
                        <RowMenu
                          label={`Actions for ${r.fullName}`}
                          actions={[
                            panelAction(r.id, "priority", "Initial review priority"),
                            panelAction(r.id, "checks", "Checks"),
                            ship
                              ? panelAction(r.id, "ship", "Ship options")
                              : panelAction(r.id, "fixes", "Fixes"),
                            panelAction(r.id, "restack", "Restack"),
                            ...(r.platform === "gitlab"
                              ? [
                                  panelAction(r.id, "token", "Token"),
                                  panelAction(r.id, "webhook", "Webhook"),
                                ]
                              : []),
                            {
                              label: "Remove",
                              run: () => void drop(r.id),
                              disabled: remove.busy,
                              destructive: true,
                            },
                          ]}
                        />
                      </td>
                    </tr>
                    {open?.id === r.id && (
                      <tr className="checks-row">
                        <td colSpan={columns}>
                          <IconButton
                            className="row-panel-close"
                            label="Close"
                            icon={X}
                            onClick={() => setOpen(null)}
                          />
                          {open.panel === "priority" && <RepoPriority r={r} onChanged={reload} />}
                          {open.panel === "checks" && (
                            <RepoChecks repoId={r.id} fullName={r.fullName} />
                          )}
                          {open.panel === "fixes" && <RepoMend r={r} onChanged={reload} />}
                          {open.panel === "ship" && <RepoShip r={r} onChanged={reload} />}
                          {open.panel === "restack" && <RepoRestack r={r} onChanged={reload} />}
                          {open.panel === "token" && <AccessToken r={r} onChanged={reload} />}
                          {open.panel === "webhook" && <RepoWebhook r={r} onChanged={reload} />}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </StackTable>
        </div>
      )}
      <div className="section">
        {props.platforms.includes("github") && <AutoEnroll />}
        {props.platforms.includes("gitlab") && <GroupEnroll />}
      </div>
      <ReviewTargetsCard />
    </>
  );
}

function LastJob(props: { r: AutoReviewRepoView }) {
  const { r } = props;
  const job = r.latest;
  if (!job) return <span className="subtle">No review since it was added</span>;
  const state = STATE[job.state];
  return (
    <div className="stack-tight">
      <span>
        <Link to={pullPath(r.platform, r.fullName, job.number)}>#{job.number}</Link>{" "}
        <Status tone={state.tone}>{state.label}</Status>{" "}
        {job.finishedAt && <span className="subtle small">{ago(job.finishedAt)}</span>}
      </span>
      {job.state === "queued" && job.error === DAILY_LIMIT_WAIT ? (
        <span className="subtle small job-error">
          The daily limit cut this review short. It runs again when the limit resets.
        </span>
      ) : job.error === REPO_CONFIG_IGNORED ? (
        <span className="subtle small job-error">
          The repository's .ocra/config.json could not be read, is not valid, or loosens a limit
          this review sets, so the review ran without what it could not use.
        </span>
      ) : (
        job.error && <span className="error-inline small job-error">{jobError(job.error)}</span>
      )}
    </div>
  );
}
