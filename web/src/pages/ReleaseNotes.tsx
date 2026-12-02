import GitMerge from "lucide-react/icons/git-merge";
import { type SubmitEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type CodePlatformKind,
  MAX_RELEASE_BODY_CHARS,
  type ReleaseNotesView,
} from "../../../src/shared/index.js";
import { ApiError, api, why } from "../api.js";
import { useRead } from "../cache.js";
import { CopyButton } from "../copy-button.js";
import { count } from "../format.js";
import { PublishDraft } from "../release-notes/publish.js";
import { ReleasePulls } from "../release-notes/pulls.js";
import { Link } from "../router.js";
import { EmptyNote, EmptyState, LoadError, Loading, PageHead, useAction } from "../ui.js";

type Platforms = {
  platforms: {
    platform: CodePlatformKind;
    linked: boolean;
    repositories: { fullName: string }[];
  }[];
};
type Range = { repo: string; from: string; to: string; hidden: boolean; reviews: boolean };

const SEP = "|";

export function ReleaseNotes() {
  const repos = useRead<Platforms>("/platforms/repos");
  const [range, setRange] = useState<Range>({
    repo: "",
    from: "",
    to: "main",
    hidden: false,
    reviews: false,
  });
  const [notes, setNotes] = useState<ReleaseNotesView | null>(null);
  /** What the notes were drafted with, so the list matches them and not the form. */
  const [drafted, setDrafted] = useState<Range | null>(null);
  const [body, setBody] = useState("");
  const draft = useAction((r: Range) => {
    const [platform = "", repo = ""] = r.repo.split(SEP);
    const query = new URLSearchParams({
      platform,
      repo,
      from: r.from.trim(),
      to: r.to.trim(),
      hidden: String(r.hidden),
      reviews: String(r.reviews),
    });
    return api<ReleaseNotesView>(`/release-notes?${query}`);
  });
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const made = await draft.run(range);
    if (!made) return;
    setNotes(made);
    setDrafted(range);
    setBody(made.body);
  };
  const set = (change: Partial<Range>) => setRange((r) => ({ ...r, ...change }));
  const choices = (repos.data?.platforms ?? [])
    .filter((p) => p.linked)
    .flatMap((p) => p.repositories.map((r) => `${p.platform}${SEP}${r.fullName}`));
  const ready = range.repo !== "" && range.from.trim() !== "" && range.to.trim() !== "";

  return (
    <>
      <PageHead
        title="Release notes"
        sub="Draft a release's notes from the pull requests merged between two tags, branches or commits, grouped by what their titles say. Nothing is kept here."
      />
      {repos.error && !repos.data ? (
        <LoadError what="your repositories" error={repos.error} retry={repos.reload} />
      ) : !repos.data ? (
        <Loading what="your repositories" />
      ) : choices.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={GitMerge}
            title="No repository to read"
            action={
              <Button variant="outline" render={<Link to="/repositories" />}>
                Connect under Repositories
              </Button>
            }
          >
            Connect a code platform under Repositories. The merged pull requests are read from it as
            you.
          </EmptyState>
        </div>
      ) : (
        <form className="card" aria-label="Range" onSubmit={submit}>
          <div className="card-head">
            <h2>Draft release notes</h2>
            <span className="subtle small">
              From the pull requests merged between two tags, branches or commits
            </span>
          </div>
          <div className="card-pad release-fields">
            <label className="grow">
              <span className="small">Repository</span>
              <select
                className="input"
                aria-label="Repository"
                value={range.repo}
                onChange={(e) => set({ repo: e.target.value })}
              >
                <option value="">Choose a repository</option>
                {choices.map((c) => (
                  <option key={c} value={c}>
                    {c.split(SEP)[1]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="small">From</span>
              <input
                className="input mono"
                aria-label="From"
                placeholder="v1.4.0"
                maxLength={200}
                value={range.from}
                onChange={(e) => set({ from: e.target.value })}
              />
            </label>
            <label>
              <span className="small">To</span>
              <input
                className="input mono"
                aria-label="To"
                maxLength={200}
                value={range.to}
                onChange={(e) => set({ to: e.target.value })}
              />
            </label>
          </div>
          {draft.error !== null && (
            <p className="error card-pad m-0" role="alert">
              {draft.error instanceof ApiError && draft.error.status === 404
                ? "No such repository, tag, branch or commit. Check both ends of the range."
                : `Could not draft the notes: ${why(draft.error)}.`}
            </p>
          )}
          <div className="card-foot release-options">
            <label className="check">
              <input
                type="checkbox"
                checked={range.hidden}
                onChange={(e) => set({ hidden: e.target.checked })}
              />
              Maintenance changes
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={range.reviews}
                onChange={(e) => set({ reviews: e.target.checked })}
              />
              ocra's review of each
            </label>
            <Button type="submit" size="sm" loading={draft.busy} disabled={draft.busy || !ready}>
              Draft notes
            </Button>
          </div>
        </form>
      )}
      {notes && drafted && (
        <>
          <section className="section card" aria-label="Pull requests in the range">
            <div className="card-head">
              <h2>Pull requests</h2>
              <span className="subtle small">
                {count(notes.pulls.length, "pull request")} ·{" "}
                <span className="mono">{notes.from}</span> to{" "}
                <span className="mono">{notes.to}</span>
              </span>
            </div>
            {notes.pulls.length === 0 ? (
              <EmptyNote>Nothing was merged in this range</EmptyNote>
            ) : (
              <div className="card-pad stack">
                {notes.truncated && (
                  <p className="note m-0">
                    The range holds more than one draft reads: these are its first{" "}
                    {notes.pulls.length}. Draft a shorter range for the rest.
                  </p>
                )}
                <ReleasePulls
                  pulls={notes.pulls}
                  marker={notes.platform === "gitlab" ? "!" : "#"}
                  showHidden={drafted.hidden}
                />
              </div>
            )}
          </section>
          <section className="section card" aria-label="Notes">
            <div className="card-head">
              <h2>Notes</h2>
              <span className="subtle small">
                Markdown, yours to edit before you copy or publish it
              </span>
              <span className="row-gap">
                {body !== notes.body && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setBody(notes.body)}
                  >
                    Back to the draft
                  </Button>
                )}
                <CopyButton text={body} label="Copy Markdown" said="Markdown copied" size="sm" />
              </span>
            </div>
            <div className="card-pad">
              <textarea
                className="input mono release-body"
                aria-label="Release notes in Markdown"
                rows={16}
                maxLength={MAX_RELEASE_BODY_CHARS}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>
          </section>
          {notes.drafts ? (
            <PublishDraft key={`${notes.repo} ${notes.to}`} notes={notes} body={body} />
          ) : (
            <p className="subtle small">
              This platform keeps no draft releases. Copy the Markdown into a release there.
            </p>
          )}
        </>
      )}
    </>
  );
}
