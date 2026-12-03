import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  CodePlatformKind,
  LineComment,
  MergeQueueView,
  PullActionOutcome,
  PullDescriptionDraftView,
  PullFilesView,
} from "../../../src/shared/index.js";
import { api } from "../api.js";
import { useRead } from "../cache.js";
import { FixJobsOf } from "../fixes/fix-jobs.js";
import { ResolveConflicts } from "../fixes/resolve-conflicts.js";
import { useFixesRead } from "../fixes/use-fixes.js";
import { useBeside } from "../inbox/queue.js";
import { usePageCommands } from "../page-commands.js";
import { PlatformMark } from "../platform-mark.js";
import { pullNumber } from "../platform-names.js";
import { PullBatch } from "../pull/batch.js";
import { SinceBar, sinceFiles, useSince } from "../pull/changes-since.js";
import { ChecksBox } from "../pull/checks-box.js";
import { CiBox } from "../pull/ci-box.js";
import { useClearance } from "../pull/clearance.js";
import { MERGE_ID, pullCommands } from "../pull/commands.js";
import { CompactBar } from "../pull/compact-bar.js";
import { commentsByFile, conversationOf, jumpOf } from "../pull/conversation.js";
import { ConversationColumn, useConversationOpen } from "../pull/conversation-column.js";
import { useDecided } from "../pull/decided.js";
import { DescriptionBox } from "../pull/description-box.js";
import { DiffBar } from "../pull/diff-bar.js";
import { useDiffLayout, useDiffWhitespace, useDiffWrap, useHeld } from "../pull/diff-layout.js";
import { ThreadsOnDiff } from "../pull/diff-threads.js";
import { MarkReady } from "../pull/draft-toggle.js";
import { EarlierFindings, useEarlierFindings } from "../pull/earlier-findings.js";
import { FileDiff } from "../pull/file-diff.js";
import { FileList } from "../pull/file-list.js";
import { fileAtHead } from "../pull/file-menu.js";
import { treeOrder } from "../pull/file-tree.js";
import { NoFileShown } from "../pull/file-view-menu.js";
import { useFileViews, useSameList } from "../pull/file-views.js";
import { usePullFindings } from "../pull/findings.js";
import { GenerateBox } from "../pull/generate-box.js";
import { useHeadMoved } from "../pull/head-moved.js";
import { JumpToCode } from "../pull/jump-to-code.js";
import { LabelsBox } from "../pull/labels-box.js";
import { usePullLive } from "../pull/live.js";
import { MergeCard } from "../pull/merge-card.js";
import { MergeStep } from "../pull/merge-now.js";
import { PullMeta } from "../pull/meta.js";
import { PullMoreMenu } from "../pull/more-menu.js";
import { OcraCommands } from "../pull/ocra-commands.js";
import { OcraReviewBox } from "../pull/ocra-review-box.js";
import { PullFailed, PullLoading } from "../pull/opening.js";
import { DONE, type Done, OUTCOME } from "../pull/outcome.js";
import { PullPageNotes } from "../pull/page-notes.js";
import { pullPath } from "../pull/path.js";
import { PeopleCard, usePullPeople } from "../pull/people.js";
import { AskOcraButton, AskOcraDock } from "../pull/pull-chat.js";
import { QueueBox } from "../pull/queue-box.js";
import { ReadinessBox, useReadiness } from "../pull/readiness-box.js";
import { ReviewDialog, reviewName, reviewVerdicts } from "../pull/review-dialog.js";
import { ReviewNowBox } from "../pull/review-now-box.js";
import { ReviewerStack } from "../pull/reviewer-stack.js";
import { ReviewersPanel } from "../pull/reviewers.js";
import { SearchBar } from "../pull/search-bar.js";
import { StackPanel } from "../pull/stack.js";
import { conflicts, nextStep, PullStatus } from "../pull/status.js";
import { usePullThreads } from "../pull/thread-steps.js";
import { ThreadsPanel } from "../pull/threads.js";
import { UpdateBranch } from "../pull/update-branch.js";
import { type SearchFocus, useDiffSearch } from "../pull/use-diff-search.js";
import { useVersions, versionFiles } from "../pull/versions.js";
import { useViewed } from "../pull/viewed.js";
import { rememberPull } from "../recent-pulls.js";
import { ShipBox } from "../ship/ship-box.js";
import { useShip } from "../ship/state.js";
import { usePageTitle } from "../title.js";
import { useToast } from "../toast.js";
import { useLoad } from "../ui.js";

// A pull request in the console: its changed files read live from the
// platform as the signed-in user, and their review, comment and merge sent
// back as them. Writes name the head the page read, so a pull request that
// moved since is refused rather than reviewed or merged blind.

const NO_FILES: PullFilesView["files"] = [];

export function PullPage(props: {
  platform: string;
  repo: string;
  number: string;
  /** Whether this server runs ocra itself, which writing tests and docstrings needs. */
  runner?: boolean;
  githubLogin?: string;
}) {
  const platform = props.platform as CodePlatformKind;
  const number = Number(props.number);
  const ref = { platform, repo: props.repo, number };
  const query = new URLSearchParams({ platform, repo: props.repo, number: props.number });
  const whitespace = useDiffWhitespace();
  const filter = whitespace.hidden ? "&whitespace=ignore" : "";
  // A diff can be large: the last one shown is kept for this tab only.
  const read = useRead<PullFilesView>(`/pulls/files?${query}${filter}`, { memoryOnly: true });
  const { error, reload, stale } = read;
  // The diff drawn, and how it was asked for: the last one stays while the other way is read.
  const drawn = useHeld(read.data && { data: read.data, filter }, query.toString());
  const data = drawn?.data;
  // Opening the page marks the pull request read as of what it read now (not the copy shown
  // while it reads); the inbox shows it unread otherwise.
  const committed = useHeadMoved(data?.head, reload);
  const { repo } = props;
  const updatedAt = stale ? undefined : data?.updatedAt;
  const head = data?.head;
  const since = useSince(query.toString(), filter);
  const versions = useVersions(query.toString(), head);
  const compared = since.ready;
  useEffect(() => {
    // The comparison reads the last visit's mark, so it goes first.
    if (!updatedAt || !compared) return;
    const mark = { platform, repo, number, updatedAt, head };
    api("/pulls/seen", { method: "POST", body: JSON.stringify(mark) }).catch(() => undefined);
  }, [platform, repo, number, updatedAt, head, compared]);
  const { fixes, reload: readFixes } = useFixesRead(
    head ? `/pulls/fixes?${query}&head=${head}` : null,
  );
  const found = usePullFindings(head ? `/pulls/findings?${query}&head=${head}` : null);
  const earlier = useEarlierFindings(head ? `/pulls/findings/earlier?${query}&head=${head}` : null);
  const readFindings = found.reload;
  const fixProposed = useCallback(() => {
    readFixes();
    readFindings();
  }, [readFixes, readFindings]);
  const decided = useDecided();
  const findings = found.findings.filter((f) => !decided.has(f.id));
  const queue = useRead<MergeQueueView>(`/pulls/queue?${query}`);
  const [pending, setPending] = useState<LineComment[]>([]);
  const toast = useToast();
  const said = (what: Done, outcome: PullActionOutcome) => {
    if (outcome !== "done") toast(`${what}: ${OUTCOME[outcome]}`, "error");
    else if (DONE[what]) toast(DONE[what], "success");
  };
  const [reviewing, setReviewing] = useState(false);
  const [peopleRev, setPeopleRev] = useState(0);
  const people = usePullPeople(ref, peopleRev);
  const [asking, setAsking] = useState(false);
  const [readinessRev, setReadinessRev] = useState(0);
  const description = useLoad(
    () =>
      head
        ? api<PullDescriptionDraftView>(`/pulls/description-draft?${query}`)
        : Promise.resolve(undefined),
    [query.toString(), head],
  );
  const readDescription = description.reload;
  const { ship } = useShip(props.runner === true);
  const reviewed = useCallback(() => {
    readDescription();
    readFindings();
    readFixes();
  }, [readDescription, readFindings, readFixes]);
  const code = useRef<HTMLDivElement>(null);
  const [headEl, setHeadEl] = useState<HTMLElement | null>(null);
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useClearance(barEl);
  const numbered = pullNumber(platform, props.number);
  const where = `${props.repo} ${numbered}`;
  const title = data?.title ?? where;
  usePageTitle(data?.title ? `${numbered} ${data.title}` : undefined);
  useEffect(() => {
    if (!data?.title) return;
    rememberPull({ to: pullPath(platform, props.repo, number), title: data.title, ref: where });
  }, [data?.title, platform, props.repo, number, where]);
  const beside = useBeside(pullPath(platform, props.repo, number));
  const viewed = useViewed(ref, data, (o) => said("Viewed", o));
  const layout = useDiffLayout();
  const wrap = useDiffWrap(layout.narrow);
  const otherLayout = layout.picked === "split" ? "unified" : "split";
  const threads = usePullThreads(ref, () => setReadinessRev((n) => n + 1));
  const liveRev = usePullLive(number, reload, reviewed, threads.read.reload);
  const readiness = useReadiness(ref, head, readinessRev + liveRev);
  const convo = useConversationOpen();
  // A conversation's line being shown, for the files as drawn when it was asked for.
  const [jump, setJump] = useState<(SearchFocus & { drawn: string }) | null>(null);
  const fileViews = useFileViews(query.toString());
  const isViewed = (f: { path: string }) => viewed.isViewed(f.path);
  const search = useDiffSearch(
    useSameList(
      fileViews.narrow(
        versionFiles(versions) ?? sinceFiles(since) ?? data?.files ?? NO_FILES,
        isViewed,
      ),
    ),
  );
  // Their own pull request is not theirs to review: the head leads with no step rather than that one.
  const own = platform === "github" && data?.author === props.githubLogin;
  const verdicts = data ? reviewVerdicts(data, own) : [];
  usePageCommands(
    "This pull request",
    pullCommands({
      data,
      code,
      review:
        verdicts.length > 0
          ? { label: reviewName(verdicts), run: () => setReviewing(true) }
          : undefined,
      ask: () => setAsking(true),
      toggleViewed: viewed.toggle,
      toggleConversation: convo.toggle,
      switchLayout: layout.narrow
        ? undefined
        : { to: otherLayout, run: () => layout.pick(otherLayout) },
      whitespace: { hidden: whitespace.hidden, toggle: () => whitespace.pick(!whitespace.hidden) },
      beside,
      say: (text) => toast(text),
    }),
  );
  if (error && !data) {
    return <PullFailed platform={platform} where={where} error={error} retry={reload} />;
  }
  if (!data) return <PullLoading platform={platform} where={where} />;
  const done = (what: Done, outcome: PullActionOutcome) => {
    said(what, outcome);
    if (outcome === "done" && what === "Review") setPending([]);
    // A resolved thread, a review or a draft switch changes what merge readiness counts.
    if (outcome === "done") setReadinessRev((n) => n + 1);
    // A committed fix moves the head, and a merge settled the pull request: what the page read is out of date.
    if (outcome === "done" && what === "Fix") committed();
    if (outcome === "done" && (what === "Merge" || what === "Title" || what === "State")) reload();
  };
  const settled = data.state === "merged" || data.state === "closed";
  const refresh = () => {
    reload();
    setReadinessRev((n) => n + 1);
  };
  const narrowed = versionFiles(versions) ?? sinceFiles(since);
  const listed = treeOrder(narrowed ?? data.files);
  const shown = fileViews.narrow(listed, isViewed);
  const items = conversationOf(threads.threads, narrowed === null ? findings : []);
  const onFile = commentsByFile(items);
  const drawnAs = `${versions.range?.from ?? ""}:${versions.range?.to ?? since.picked ?? ""}:${drawn?.filter}`;
  const goTo = (item: (typeof items)[number]) => {
    // A conversation on a file the view leaves out shows all files first.
    const hidden = !shown.some((f) => f.path === item.path);
    if (hidden) fileViews.pick(null);
    const to = jumpOf(listed, item, (jump?.step ?? 0) + 1);
    const scroll = () =>
      document.getElementById(`file-${item.path}`)?.scrollIntoView({ block: "start" });
    if (to) setJump({ ...to, drawn: drawnAs });
    else if (hidden) requestAnimationFrame(scroll);
    else scroll();
  };
  const commentsOn = (path: string) => {
    const on = onFile.get(path);
    return on && { count: on.count, open: () => goTo(on.first) };
  };
  const queues = queue.data?.enabled === true;
  const step = nextStep(
    readiness,
    queues ? queue.data?.entry === null : data.mergeMethods.length > 0,
  );
  const status = (
    <PullStatus state={data.state} view={readiness} queued={queue.data?.entry?.state ?? null} />
  );
  const reviewers = <ReviewerStack view={people.data} />;
  const actions = (
    <>
      <AskOcraButton open={asking} onOpen={() => setAsking(true)} />
      {verdicts.length > 0 && (
        <Button
          variant={step === "review" && !settled && !own ? "default" : "outline"}
          onClick={() => setReviewing(true)}
        >
          {reviewName(verdicts)}
          {pending.length > 0 && <span className="num">{pending.length}</span>}
        </Button>
      )}
      {!settled && (
        <MarkReady pull={ref} primary={step === "ready"} onDone={(o) => done("Draft", o)} />
      )}
      {!settled && step === "merge" && <MergeStep queues={queues} />}
      {data.state !== "merged" && (
        <PullMoreMenu
          pull={ref}
          title={data.title}
          state={data.state === "closed" ? "closed" : "open"}
          onDone={done}
        />
      )}
    </>
  );
  return (
    <PullBatch pull={ref} head={data.head} onCommitted={committed}>
      <p className="pull-where">
        <PlatformMark platform={platform} size={14} />
        {data.url ? (
          <a href={data.url} target="_blank" rel="noopener noreferrer">
            {where}
          </a>
        ) : (
          where
        )}
      </p>
      <header className="pull-head" ref={setHeadEl}>
        <div className="pull-head-row">
          <h1>{title}</h1>
          <div className="pull-actions">{actions}</div>
        </div>
        <PullMeta data={data} status={status} reviewers={reviewers} />
      </header>
      <CompactBar
        head={headEl}
        number={numbered}
        title={title}
        status={status}
        reviewers={reviewers}
        actions={actions}
        onAnchor={setBarEl}
      />
      <PullPageNotes platform={platform} state={data.state} truncated={data.truncated} />
      <div className="pull-overview">
        <div className="pull-about">
          <StackPanel
            pull={ref}
            mergeMethods={data.mergeMethods}
            onMerged={reload}
            restack={
              !settled &&
              !readiness?.canUpdateBranch && (
                <UpdateBranch pull={ref} head={data.head} onChanged={refresh} bare />
              )
            }
          />
          <DescriptionBox
            pull={ref}
            view={description.data}
            editable={!settled}
            onDone={(o) => {
              done("Description", o);
              if (o === "done") description.reload();
            }}
          />
          <ThreadsPanel pull={ref} threads={threads} onDone={(o) => done("Review threads", o)} />
        </div>
        <aside className="pull-rail" aria-label="Status">
          <div className="pull-ship">
            {!settled && (
              <ReadinessBox view={readiness}>
                {readiness?.canUpdateBranch && (
                  <UpdateBranch pull={ref} head={data.head} onChanged={refresh} />
                )}
                {conflicts(readiness) && <ResolveConflicts pull={ref} onChanged={refresh} />}
              </ReadinessBox>
            )}
            <div id={MERGE_ID} className="pull-merge">
              {settled ? null : queue.data?.enabled ? (
                <QueueBox
                  view={queue.data}
                  pull={ref}
                  head={data.head}
                  primary={step === "merge"}
                  unmet={readiness?.ready === "unmet"}
                  onDone={(o) => done("Merge queue", o)}
                  reload={queue.reload}
                  onLeft={refresh}
                />
              ) : (
                !queue.loading &&
                data.mergeMethods.length > 0 && (
                  <MergeCard
                    data={data}
                    pull={ref}
                    ready={step === "merge"}
                    unmet={readiness?.ready === "unmet"}
                    conflicts={conflicts(readiness)}
                    onDone={(o) => done("Merge", o)}
                  />
                )
              )}
            </div>
          </div>
          <OcraReviewBox
            review={description.data?.review}
            open={findings.length}
            earlier={<EarlierFindings findings={earlier} />}
          >
            {props.runner && !settled ? (
              <>
                <ReviewNowBox pull={ref} head={data.head} onReviewed={reviewed} />
                <OcraCommands pull={ref} />
              </>
            ) : undefined}
          </OcraReviewBox>
          {props.runner && ship && (
            <ShipBox
              pull={ref}
              description={description.data?.body}
              settled={settled}
              rev={liveRev}
            />
          )}
          <CiBox pull={ref} head={data.head} />
          <ChecksBox pull={ref} head={data.head} />
          <PeopleCard
            pull={ref}
            read={people}
            editable={!settled}
            onChanged={() => setPeopleRev((n) => n + 1)}
          />
          <ReviewersPanel pull={ref} rev={peopleRev} onChanged={() => setPeopleRev((n) => n + 1)} />
          <LabelsBox pull={ref} onDone={(o) => done("Labels", o)} />
          {props.runner && !settled && <GenerateBox pull={ref} head={data.head} />}
        </aside>
      </div>
      <div className={`pull-frame${convo.open ? " has-convo" : ""}`} ref={code}>
        <aside className="pull-side">
          <FileList files={listed} shown={shown} isViewed={isViewed} views={fileViews} />
        </aside>
        <div className="pull-main">
          <SearchBar search={search} />
          <div className="diff-toolbar">
            <SinceBar since={since} versions={versions} />
            <DiffBar layout={layout} wrap={wrap} whitespace={whitespace} />
          </div>
          {shown.length === 0 && listed.length > 0 && (
            <NoFileShown onShowAll={() => fileViews.pick(null)} />
          )}
          <FixJobsOf query={query.toString()} onProposed={fixProposed}>
            <ThreadsOnDiff threads={threads}>
              {shown.map((f) => (
                <FileDiff
                  key={`${drawnAs}:${f.path}`}
                  hideWhitespace={drawn?.filter !== ""}
                  layout={layout.drawn}
                  wrap={wrap.drawn}
                  found={search.found.get(f.path)}
                  focus={
                    search.focus?.path === f.path
                      ? search.focus
                      : jump?.path === f.path && jump.drawn === drawnAs
                        ? jump
                        : null
                  }
                  comments={commentsOn(f.path)}
                  atHead={f.status === "removed" ? null : fileAtHead(data.url, data.head, f.path)}
                  context={{ pull: ref, head: data.head }}
                  readOnly={narrowed !== null}
                  noPatch={
                    versions.view?.lines === false
                      ? `Changed between these versions (${f.status}); the platform sends no lines for this compare.`
                      : undefined
                  }
                  file={f}
                  viewed={viewed.isViewed(f.path)}
                  onViewed={(v) => viewed.mark(f.path, v)}
                  pending={pending}
                  onComment={(c) => setPending([...pending, c])}
                  onDrop={(c) => setPending(pending.filter((x) => x !== c))}
                  findings={narrowed === null ? findings.filter((x) => x.file === f.path) : []}
                  review={found.review?.id ?? null}
                  onDecided={decided.decide}
                  fixes={
                    narrowed === null
                      ? fixes.filter((x) => x.file === f.path && !decided.has(x.finding))
                      : []
                  }
                  onFixDone={(o) => done("Fix", o)}
                />
              ))}
            </ThreadsOnDiff>
          </FixJobsOf>
        </div>
        <ConversationColumn items={items} open={convo.open} onToggle={convo.toggle} onJump={goTo} />
      </div>
      <JumpToCode target={code} />
      <ReviewDialog
        data={data}
        pull={ref}
        verdicts={verdicts}
        pending={pending}
        wholeDiff={narrowed === null}
        open={reviewing}
        onClose={() => setReviewing(false)}
        onDone={(o) => done("Review", o)}
      />
      {asking && (
        <AskOcraDock
          pull={ref}
          findings={findings}
          files={data.files.map((f) => f.path)}
          onClose={() => setAsking(false)}
        />
      )}
    </PullBatch>
  );
}
