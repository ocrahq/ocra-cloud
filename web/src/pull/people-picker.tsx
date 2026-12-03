import Search from "lucide-react/icons/search";
import {
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { useMarkedGlide } from "@/glide";
import {
  MAX_PEOPLE_PREFIX,
  type PullCandidate,
  type PullCandidatesView,
} from "../../../src/shared/index.js";
import { api } from "../api.js";
import { PersonMark } from "../person-mark.js";

// The search shares the platforms' request allowance, so a keystroke waits before it asks.
const WAIT_MS = 250;

type Found = { prefix: string; view: PullCandidatesView | null };

function useCandidates(repoQuery: string, prefix: string) {
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    if (!prefix) return;
    let live = true;
    const timer = setTimeout(() => {
      api<PullCandidatesView>(
        `/pulls/people/candidates?${repoQuery}&${new URLSearchParams({ prefix })}`,
      ).then(
        (view) => live && setFound({ prefix, view }),
        () => live && setFound({ prefix, view: null }),
      );
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [repoQuery, prefix]);
  return prefix && found?.prefix === prefix ? found : null;
}

/** The property's row, from its name to the card's inner edge: the head has no box of its own (`display: contents`). */
function rowOf(title: RefObject<HTMLElement | null>) {
  return {
    getBoundingClientRect() {
      const name = title.current;
      const card = name?.closest(".pull-props");
      if (!name || !card) return new DOMRect();
      const at = name.getBoundingClientRect();
      const edge =
        card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
      return new DOMRect(at.left, at.top, edge - at.left, at.height);
    },
  };
}

/** The repository's people whose login starts with what is typed, under the row it adds to; picking one closes it. */
export function PeoplePicker(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What opens it: the row's add control. */
  trigger: ReactElement;
  /** The property's name, where the search lines up from. */
  title: RefObject<HTMLElement | null>;
  repoQuery: string;
  label: string;
  /** Logins already in the list being added to. */
  taken: readonly string[];
  onPick: (login: string) => void;
}) {
  return (
    <Popover open={props.open} onOpenChange={props.onOpenChange}>
      <PopoverTrigger render={props.trigger} />
      <PopoverPopup
        anchor={() => rowOf(props.title)}
        align="start"
        className="people-picker"
        aria-label={props.label}
      >
        <PeopleSearch {...props} />
      </PopoverPopup>
    </Popover>
  );
}

function PeopleSearch(props: {
  repoQuery: string;
  label: string;
  taken: readonly string[];
  onPick: (login: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const prefix = typed.trim().slice(0, MAX_PEOPLE_PREFIX);
  const answer = useCandidates(props.repoQuery, prefix);
  const open = (answer?.view?.candidates ?? []).filter((c) => !props.taken.includes(c.login));
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  useMarkedGlide(list, "data-highlighted");
  const current = Math.min(at, Math.max(open.length - 1, 0));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      if (open.length) setAt((current + step + open.length) % open.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = open[current];
      if (pick) props.onPick(pick.login);
    }
  };
  const searching = prefix !== "" && !answer;
  return (
    <>
      <div className="people-search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          aria-label={props.label}
          aria-controls={listId}
          placeholder="Search by username"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setAt(0);
          }}
          onKeyDown={onKey}
        />
        {searching && <Spinner className="size-3.5" />}
      </div>
      <ul
        id={listId}
        ref={list}
        className="people-found glide"
        aria-label="People found"
        hidden={!answer}
      >
        {open.map((c: PullCandidate, i) => (
          <li key={c.login}>
            <button
              type="button"
              className="people-option"
              data-highlighted={i === current ? "" : undefined}
              onMouseMove={() => setAt(i)}
              onClick={() => props.onPick(c.login)}
            >
              <PersonMark login={c.login} />
              <span className="people-login">{c.login}</span>
              {c.name && <span className="people-name">{c.name}</span>}
            </button>
          </li>
        ))}
        {answer && open.length === 0 && (
          <li className="people-note">
            {answer.view ? "No one else matches." : "The platform did not answer."}
          </li>
        )}
        {answer?.view?.truncated && <li className="people-note">Type more to narrow it.</li>}
      </ul>
    </>
  );
}
