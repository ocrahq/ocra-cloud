import InboxIcon from "lucide-react/icons/inbox";
import Plug from "lucide-react/icons/plug";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PullView } from "../../../src/shared/index.js";
import { api, type Me, why } from "../api.js";
import { useCached } from "../cache.js";
import { GetStarted } from "../first-run/get-started.js";
import { ago } from "../format.js";
import { usePullsChanged } from "../inbox/changes.js";
import { useCollapsed } from "../inbox/collapsed.js";
import { inboxCommands } from "../inbox/commands.js";
import { useGrouping } from "../inbox/grouping.js";
import { useHeldOrder } from "../inbox/hold-order.js";
import { InboxMenu } from "../inbox/inbox-menu.js";
import { rememberQueue } from "../inbox/queue.js";
import { ColumnHead, PullRow } from "../inbox/row.js";
import { SectionMenu } from "../inbox/section-menu.js";
import {
  type Filters,
  type InboxAnswer,
  inboxSections,
  reposOf,
  reviewAsked,
  rowsOf,
  type ShownSection,
  stackRun,
  statusSections,
} from "../inbox/sections.js";
import { useUnreadMarks } from "../inbox/unread.js";
import { ViewDrawer } from "../inbox/view-drawer.js";
import { forgetSharedView, sharedView, usePullViews, type ViewDraft } from "../inbox/views.js";
import { useListCursor } from "../list-cursor.js";
import { FilterMenu } from "../list-filter.js";
import { usePageCommands } from "../page-commands.js";
import { platformsText } from "../platform-names.js";
import { pullPath } from "../pull/path.js";
import { Link, navigate } from "../router.js";
import { useShip } from "../ship/state.js";
import { useTitleCount } from "../title.js";
import { EmptyState, LoadError, Loading, PageHead } from "../ui.js";

type Editing = { draft: ViewDraft; view?: PullView };
const BLANK: ViewDraft = { name: "", filters: { roles: ["author"], states: ["open"] } };

/** A list read a while ago may show a pull request as it was then, not as it is. */
const readBefore = (at: number | undefined) =>
  at !== undefined && Date.now() - at > 60_000
    ? `This list was read ${ago(new Date(at).toISOString())}.`
    : "";

/** The toolbar's one line while the list is read again: how old the one shown is. */
const refreshing = (at: number | undefined) =>
  at !== undefined && Date.now() - at > 60_000
    ? `Refreshing, read ${ago(new Date(at).toISOString())}`
    : "Refreshing…";

const readInbox = () => api<InboxAnswer>("/platforms/pulls");

export function Inbox(props: { me?: Me }) {
  const {
    data: cached,
    error,
    reload,
    stale,
    change,
    readAt,
  } = useCached("/platforms/pulls", readInbox);
  usePullsChanged(cached && !stale ? (cached.changedAt ?? null) : undefined, reload);
  const views = usePullViews();
  const marks = useUnreadMarks(cached, change, readInbox);
  const { data } = marks;
  const [filters, setFilters] = useState<Filters>({ text: "", repo: "" });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [offered, setOffered] = useState(() => sharedView(location.search));
  const [failed, setFailed] = useState<unknown>(null);
  const { collapsed, toggle } = useCollapsed();
  const { ship } = useShip(props.me?.autoReview === true);
  const { grouping, pick } = useGrouping(ship);
  const byStatus = grouping === "status";
  const finder = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => (data ? rowsOf(data) : []), [data]);
  const sections = useHeldOrder(
    useMemo(
      () => (byStatus ? statusSections(rows, filters) : inboxSections(rows, filters, views.views)),
      [byStatus, rows, filters, views.views],
    ),
    list,
  );
  const visible = sections.flatMap((s) => (collapsed.has(s.key) ? [] : s.rows));
  const cursor = useListCursor(visible.length, list, true);
  useTitleCount(useMemo(() => reviewAsked(rows), [rows]));
  const hidden = views.views.filter((v) => v.hidden);
  // Only what the search and repository let through: a filtered toolbar never marks rows it hides.
  const unread = useMemo(
    () => [...new Set(sections.flatMap((s) => s.rows))].filter((r) => r.unread),
    [sections],
  );
  const arrange = (change: Promise<unknown>) => {
    setFailed(null);
    change.catch(setFailed);
  };
  const arrangeOf = (view: PullView, place: number) => ({
    edit: () => setEditing({ draft: view, view }),
    up: place > 0 ? () => arrange(views.move(view, -1)) : undefined,
    down: place < sections.length - 1 ? () => arrange(views.move(view, 1)) : undefined,
    hide: () => arrange(views.setHidden(view, true)),
  });

  useEffect(() => {
    rememberQueue(visible.map((r) => pullPath(r.platform, r.repo, r.number)));
  });

  const open = (r = visible[cursor.current]) => {
    if (!r) return;
    marks.opened(r);
    navigate(pullPath(r.platform, r.repo, r.number));
  };
  const commands = inboxCommands({
    row: visible[cursor.current],
    move: cursor.move,
    open,
    find: () => finder.current?.focus(),
    refresh: reload,
    toggleRead: (r) => marks.mark([r], r.unread),
    markAllRead: unread.length > 0 ? () => marks.mark(unread, true) : null,
    newSection: () => setEditing({ draft: BLANK }),
  });
  usePageCommands("This inbox", commands);

  const filter = (change: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...change }));
    cursor.reset();
  };
  const filtering = Boolean(filters.text || filters.repo);
  const dismissOffer = () => {
    forgetSharedView();
    setOffered(null);
  };
  let index = 0;

  return (
    <>
      <PageHead
        title="Pull requests"
        sub="What waits on you across every connected platform, read live."
      />
      {offered && (
        <div className="note" role="status">
          <span className="grow">Someone shared the section “{offered.name}” with you.</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setEditing({ draft: offered });
              dismissOffer();
            }}
          >
            Add it
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={dismissOffer}>
            Dismiss
          </Button>
        </div>
      )}
      <div className="inbox-tools">
        <input
          ref={finder}
          type="search"
          className="input"
          placeholder="Find by repository, title or author"
          aria-label="Find"
          value={filters.text}
          onChange={(e) => filter({ text: e.target.value })}
          onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()}
        />
        <FilterMenu
          dimensions={[
            {
              key: "repo",
              label: "Repository",
              value: filters.repo,
              options: reposOf(rows).map((r) => ({ value: r, label: r })),
            },
          ]}
          onChange={(_, repo) => filter({ repo })}
        />
        <span className="muted small grow inbox-refresh" role="status">
          {data && stale ? refreshing(readAt) : ""}
        </span>
        <InboxMenu
          grouping={grouping}
          pick={pick}
          newSection={byStatus ? undefined : () => setEditing({ draft: BLANK })}
          markAllRead={unread.length > 0 ? () => marks.mark(unread, true) : undefined}
          markAllLabel={filtering ? `Mark ${unread.length} read` : "Mark all read"}
        />
      </div>
      {error && data ? (
        <p className="error small row-gap inbox-old" role="alert">
          <span className="grow">
            Could not refresh: {why(error)}. {readBefore(readAt)}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={reload}>
            Try again
          </Button>
        </p>
      ) : null}
      <PlatformNotes data={data} retry={reload} />
      {props.me && <GetStarted me={props.me} hideable />}
      {error && !data ? (
        <LoadError what="pull requests" error={error} retry={reload} />
      ) : !data || !views.ready ? (
        <Loading what="pull requests" />
      ) : !data.platforms.some((p) => p.linked) ? (
        <div className="section card">
          <EmptyState
            icon={Plug}
            title="Connect a platform"
            action={
              <Button variant="outline" render={<Link to="/repositories" />}>
                Connect under Repositories
              </Button>
            }
          >
            Link {platformsText(data.platforms.map((p) => p.platform))} to see the pull requests
            that wait on you.
          </EmptyState>
        </div>
      ) : sections.every((s) => s.rows.length === 0) ? (
        <div className="section card">
          <EmptyState
            icon={InboxIcon}
            title={filtering ? "No pull request matches" : "Nothing waits on you"}
            {...(filtering && {
              action: (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => filter({ text: "", repo: "" })}
                >
                  Clear filters
                </Button>
              ),
            })}
          >
            {filtering
              ? "Nothing in any section matches this search and repository."
              : "Pull requests asking your review, and your own open ones, appear here."}
          </EmptyState>
        </div>
      ) : (
        <div ref={list} className="inbox-sections card">
          <ColumnHead />
          {sections.map((s, place) => (
            <Section
              key={s.key}
              s={s}
              open={!collapsed.has(s.key)}
              toggle={() => toggle(s.key)}
              menu={
                <SectionMenu
                  title={s.title}
                  {...(s.view && { arrange: arrangeOf(s.view, place) })}
                  markRead={
                    s.rows.some((r) => r.unread) ? () => marks.mark(s.rows, true) : undefined
                  }
                />
              }
            >
              {!collapsed.has(s.key) &&
                s.rows.map((r, at) => {
                  const i = index++;
                  return (
                    <PullRow
                      key={`${r.host}:${r.id}`}
                      r={r}
                      i={i}
                      current={i === cursor.current}
                      run={stackRun(s.rows, at)}
                      onOpen={() => marks.opened(r)}
                      onMark={(read) => marks.mark([r], read)}
                    />
                  );
                })}
            </Section>
          ))}
        </div>
      )}
      {!byStatus && hidden.length > 0 && (
        <p className="inbox-hidden muted small">
          Hidden:
          {hidden.map((v) => (
            <Button
              key={v.id}
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Show ${v.name}`}
              onClick={() => arrange(views.setHidden(v, false))}
            >
              {v.name}
            </Button>
          ))}
        </p>
      )}
      {failed !== null && (
        <p className="error" role="alert">
          Could not change the sections: {why(failed)}.
        </p>
      )}
      {marks.failed !== null && (
        <p className="error" role="alert">
          Could not mark the pull requests: {why(marks.failed)}.
        </p>
      )}
      {editing && (
        <ViewDrawer
          initial={editing.draft}
          repos={reposOf(rows)}
          editing={Boolean(editing.view)}
          onSave={(draft) => (editing.view ? views.save(editing.view, draft) : views.add(draft))}
          {...(editing.view && { onDelete: () => views.remove(editing.view as PullView) })}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function Section(props: {
  s: ShownSection;
  open: boolean;
  toggle: () => void;
  menu: React.ReactNode;
  children: React.ReactNode;
}) {
  const { s } = props;
  return (
    <section className={`inbox-group${s.rows.length ? "" : " is-empty"}`} aria-label={s.title}>
      <div className="inbox-group-head">
        <button
          type="button"
          className="section-toggle"
          aria-expanded={props.open}
          onClick={props.toggle}
        >
          <span className="fold" aria-hidden="true" />
          <h2>{s.title}</h2>
          <span className="count">{s.rows.length}</span>
        </button>
        {props.menu}
      </div>
      {props.open && props.children}
    </section>
  );
}

function PlatformNotes(props: { data: InboxAnswer | undefined; retry: () => void }) {
  const platforms = props.data?.platforms ?? [];
  return (
    <>
      {platforms
        .filter((p) => p.failed)
        .map((p) => (
          <p key={p.host} className="error" role="alert">
            Could not read pull requests from {p.host}.{" "}
            <Button type="button" variant="outline" size="sm" onClick={props.retry}>
              Try again
            </Button>
          </p>
        ))}
      {platforms
        .filter((p) => !p.linked && platforms.some((q) => q.linked))
        .map((p) => (
          <p key={p.host} className="muted small">
            {p.host} is not connected. <Link to="/repositories">Connect it under Repositories</Link>
            .
          </p>
        ))}
      {platforms.some((p) => p.more) && (
        <p className="muted small">
          Showing the 50 most recently updated open pull requests of each list.
        </p>
      )}
    </>
  );
}
