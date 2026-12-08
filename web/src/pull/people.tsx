import Plus from "lucide-react/icons/plus";
import X from "lucide-react/icons/x";
import { useRef, useState } from "react";
import { Status, type StatusTone } from "@/components/status";
import type {
  CodePlatformKind,
  PullActionOutcome,
  PullPeopleRequest,
  PullPeopleView,
  ReviewerState,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { useRead } from "../cache.js";
import { IconButton } from "../icon-button.js";
import { PersonMark } from "../person-mark.js";
import { useAction } from "../ui.js";
import { OUTCOME } from "./outcome.js";
import { PeoplePicker } from "./people-picker.js";
import { useReloadOn } from "./reads.js";

// Who the pull request asks for a review and who it is assigned to, read
// live and changed as the user: one person at a time, then read again,
// since the platform answers a partly refused change as refused.

type Ref = { platform: CodePlatformKind; repo: string; number: number };
type List = "reviewers" | "assignees";

export const REVIEWER_STATE: Record<ReviewerState, { text: string; tone: StatusTone }> = {
  requested: { text: "Asked", tone: "quiet" },
  approved: { text: "Approved", tone: "ok" },
  changes_requested: { text: "Changes requested", tone: "warn" },
  commented: { text: "Commented", tone: "quiet" },
  dismissed: { text: "Dismissed", tone: "quiet" },
};

/** The rail's reviewers, which the head's reviewer marks lead to. */
export const REVIEWERS_ID = "reviewers";

const NOUN: Record<List, string> = { reviewers: "reviewer", assignees: "assignee" };

function Person(props: {
  login: string;
  avatar?: string | undefined;
  state?: ReviewerState;
  /** Set when the person can be taken off the list. */
  onRemove?: () => void;
  removeLabel: string;
  busy: boolean;
}) {
  const state = props.state && REVIEWER_STATE[props.state];
  return (
    <li>
      <PersonMark login={props.login} avatar={props.avatar} />
      <span className="people-login">{props.login}</span>
      {state && (
        <Status tone={state.tone} title={state.text}>
          <span className="sr-only">{state.text}</span>
        </Status>
      )}
      {props.onRemove && (
        <button
          type="button"
          className="icon-btn on-hover"
          aria-label={props.removeLabel}
          title={props.removeLabel}
          disabled={props.busy}
          onClick={props.onRemove}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

/** Who the pull request asks for a review and who it is assigned to; read again when `rev` moves. */
export function usePullPeople(pull: Ref, rev = 0) {
  const { platform, repo, number } = pull;
  const query = new URLSearchParams({ platform, repo, number: String(number) }).toString();
  const read = useRead<PullPeopleView>(`/pulls/people?${query}`);
  useReloadOn(rev, read.reload, query);
  return read;
}

export function PeopleCard(props: {
  pull: Ref;
  read: ReturnType<typeof usePullPeople>;
  /** Whether the pull request still takes changes. */
  editable: boolean;
  onChanged?: () => void;
}) {
  const { platform, repo } = props.pull;
  const repoQuery = new URLSearchParams({ platform, repo }).toString();
  const { data, reload } = props.read;
  const [adding, setAdding] = useState<List | null>(null);
  const titles = {
    reviewers: useRef<HTMLHeadingElement>(null),
    assignees: useRef<HTMLHeadingElement>(null),
  };
  const [said, setSaid] = useState<PullActionOutcome | null>(null);
  const write = useAction((list: List, change: Pick<PullPeopleRequest, "add" | "remove">) =>
    api<{ outcome: PullActionOutcome }>(`/pulls/people/${list}`, {
      method: "POST",
      body: JSON.stringify({ ...props.pull, ...change } satisfies PullPeopleRequest),
    }),
  );
  if (!data?.reviewers) return null;
  const change = async (list: List, add: string[], remove: string[]) => {
    setAdding(null);
    const r = await write.run(list, { add, remove });
    if (!r) return;
    setSaid(r.outcome === "done" ? null : r.outcome);
    reload();
    if (list === "reviewers") props.onChanged?.();
  };
  const taken: Record<List, readonly string[]> = {
    reviewers: [...data.reviewers.map((r) => r.login), ...(data.author ? [data.author] : [])],
    assignees: data.assignees,
  };
  const head = (list: List, title: string, none: string | false) => {
    const label = `Add ${NOUN[list]}`;
    const trigger = none ? (
      <button type="button" className="add-btn">
        {label}
      </button>
    ) : (
      <IconButton label={label} icon={Plus} />
    );
    return (
      <div className="row-gap checks-head">
        <h2 ref={titles[list]} className="card-title grow">
          {title}
        </h2>
        {props.editable ? (
          <PeoplePicker
            open={adding === list}
            onOpenChange={(open) => setAdding(open ? list : null)}
            trigger={trigger}
            title={titles[list]}
            repoQuery={repoQuery}
            label={label}
            taken={taken[list]}
            onPick={(login) => change(list, [login], [])}
          />
        ) : (
          none && <span className="subtle small">{none}</span>
        )}
      </div>
    );
  };
  return (
    <section
      id={REVIEWERS_ID}
      className="card card-pad stack pull-props"
      aria-label="Reviewers and assignees"
      tabIndex={-1}
    >
      {head(
        "reviewers",
        "Reviewers",
        data.reviewers.length + data.teams.length === 0 && "No one asked",
      )}
      {data.reviewers.length + data.teams.length > 0 && (
        <ul className="people-list">
          {data.reviewers.map((r) => (
            <Person
              key={r.login}
              login={r.login}
              avatar={data.avatars[r.login.toLowerCase()]}
              state={r.state}
              removeLabel={`Stop asking ${r.login}`}
              busy={write.busy}
              {...(props.editable && r.state === "requested"
                ? { onRemove: () => change("reviewers", [], [r.login]) }
                : {})}
            />
          ))}
          {data.teams.map((t) => (
            <li key={t.slug}>
              <span className="people-login">{t.name}</span>
              <span className="badge">Team asked</span>
            </li>
          ))}
        </ul>
      )}
      {data.truncated && (
        <span className="subtle small">
          More reviews than one listing reads; the rest are on the platform.
        </span>
      )}
      <div className="people-part stack">
        {head("assignees", "Assignees", data.assignees.length === 0 && "No one assigned")}
        {data.assignees.length > 0 && (
          <ul className="people-list">
            {data.assignees.map((login) => (
              <Person
                key={login}
                login={login}
                avatar={data.avatars[login.toLowerCase()]}
                removeLabel={`Unassign ${login}`}
                busy={write.busy}
                {...(props.editable ? { onRemove: () => change("assignees", [], [login]) } : {})}
              />
            ))}
          </ul>
        )}
      </div>
      {said && (
        <p className="error small m-0" role="alert">
          {OUTCOME[said]}
        </p>
      )}
      {write.error !== null && (
        <p className="error" role="alert">
          Could not change it: {why(write.error)}.
        </p>
      )}
    </section>
  );
}
