import Check from "lucide-react/icons/check";
import Lock from "lucide-react/icons/lock";
import Search from "lucide-react/icons/search";
import { type ReactNode, type SubmitEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type { CodePlatformKind } from "../../src/shared/index.js";
import { useRead } from "./cache.js";
import { Dialog } from "./dialog.js";
import { count } from "./format.js";
import { PlatformMark } from "./platform-mark.js";
import { PLATFORM_NAME } from "./platform-names.js";

// Choosing repositories to add: the ones each connected platform lists for
// the user (on GitHub, those the App is installed on), searched and picked
// several at once, and any other typed by its path.

/** The repositories each platform lists for the user, as /platforms/repos answers. */
export type ListedRepos = {
  platforms: {
    platform: CodePlatformKind;
    more?: boolean;
    repositories: { fullName: string; private?: boolean }[];
  }[];
};

export type RepoPick = { platform: CodePlatformKind; fullName: string; listed: boolean };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const keyOf = (r: { platform: CodePlatformKind; fullName: string }) =>
  `${r.platform}:${r.fullName.toLowerCase()}`;

/** Whether the platform's listing names the repository: on GitHub, that the App reaches it. */
export const listedOn = (
  listed: ListedRepos | undefined,
  repo: { platform: CodePlatformKind; fullName: string },
) =>
  (listed?.platforms ?? []).some(
    (p) =>
      p.platform === repo.platform && p.repositories.some((r) => same(r.fullName, repo.fullName)),
  );

// What each platform takes as a path: owner/name on GitHub, group/…/project on GitLab.
const PATH: Record<CodePlatformKind, RegExp> = {
  github: /^[\w.-]+\/[\w.-]+$/,
  gitlab: /^[\w.-]+(?:\/[\w.-]+)+$/,
};

export function RepoPicker(props: {
  platforms: readonly CodePlatformKind[];
  /** Repositories already added, shown as such and not offered. */
  taken: readonly { platform: CodePlatformKind; fullName: string }[];
  /** Rows under the list for how the repositories are added. */
  options?: ReactNode;
  /** Whether the options allow sending. */
  ready?: boolean;
  busy: boolean;
  error: ReactNode;
  onClose: () => void;
  onAdd: (picks: RepoPick[]) => void;
}) {
  const listing = useRead<ListedRepos>("/platforms/repos");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<RepoPick[]>([]);
  const q = query.trim();
  const taken = new Set(props.taken.map(keyOf));
  const isPicked = (r: RepoPick) => picked.some((p) => keyOf(p) === keyOf(r));
  const toggle = (r: RepoPick) =>
    setPicked(isPicked(r) ? picked.filter((p) => keyOf(p) !== keyOf(r)) : [...picked, r]);

  const listed: (RepoPick & { private: boolean })[] = (listing.data?.platforms ?? [])
    .filter((p) => props.platforms.includes(p.platform))
    .flatMap((p) =>
      p.repositories.map((r) => ({
        platform: p.platform,
        fullName: r.fullName,
        listed: true,
        private: r.private ?? false,
      })),
    );
  const shown = listed.filter((r) => r.fullName.toLowerCase().includes(q.toLowerCase()));
  const typedPicks = picked.filter((p) => !p.listed);
  const typed = props.platforms
    .filter((platform) => PATH[platform].test(q))
    .map((platform) => ({ platform, fullName: q, listed: false }))
    .filter(
      (r) => !taken.has(keyOf(r)) && !listed.some((l) => keyOf(l) === keyOf(r)) && !isPicked(r),
    );
  const open = shown.filter((r) => !taken.has(keyOf(r)));
  const allPicked = open.length > 0 && open.every(isPicked);
  const pickAll = () =>
    setPicked(
      allPicked
        ? picked.filter((p) => !open.some((r) => keyOf(r) === keyOf(p)))
        : [...picked, ...open.filter((r) => !isPicked(r))],
    );

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    props.onAdd(picked);
  };
  const n = picked.length;
  const empty = listing.data && shown.length === 0 && typed.length === 0 && typedPicks.length === 0;
  return (
    <Dialog
      title="Add repositories"
      onClose={props.onClose}
      onSubmit={submit}
      foot={
        <>
          {props.error ? (
            <span className="error small grow" role="alert">
              {props.error}
            </span>
          ) : (
            <span className="grow">
              {open.length > 1 && (
                <Button type="button" variant="ghost" size="sm" onClick={pickAll}>
                  {allPicked ? "Clear" : `Select all ${open.length}`}
                </Button>
              )}
            </span>
          )}
          <Button type="button" variant="destructive-outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={props.busy}
            disabled={props.busy || n === 0 || props.ready === false}
          >
            {n === 0 ? "Add" : `Add ${count(n, "repository", "repositories")}`}
          </Button>
        </>
      }
    >
      <label className="review-field picker-search">
        <Search size={16} aria-hidden="true" />
        <input
          aria-label="Search repositories"
          placeholder={
            props.platforms.includes("github")
              ? "Search or type owner/name"
              : "Search or type group/project"
          }
          value={query}
          maxLength={400}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <fieldset className="dialog-rows picker-list" aria-label="Repositories">
        {typedPicks.map((r) => (
          <PickRow key={keyOf(r)} repo={r} picked onToggle={() => toggle(r)} />
        ))}
        {typed.map((r) => (
          <PickRow
            key={keyOf(r)}
            repo={r}
            picked={false}
            typed={props.platforms.length > 1 ? PLATFORM_NAME[r.platform] : ""}
            onToggle={() => toggle(r)}
          />
        ))}
        {shown.map((r) =>
          taken.has(keyOf(r)) ? (
            <div key={keyOf(r)} className="dialog-row is-off">
              <PlatformMark platform={r.platform} />
              <span className="dialog-row-label">{r.fullName}</span>
              <span className="dialog-row-mark subtle small">Added</span>
            </div>
          ) : (
            <PickRow
              key={keyOf(r)}
              repo={r}
              locked={r.private}
              picked={isPicked(r)}
              onToggle={() => toggle(r)}
            />
          ),
        )}
        {!listing.data && !listing.error && <p className="picker-note">Loading…</p>}
        {empty && (
          <p className="picker-note">
            {q ? "No match. Type its full path to add it." : "Type a repository's path to add it."}
          </p>
        )}
      </fieldset>
      {props.options}
    </Dialog>
  );
}

function PickRow(props: {
  repo: RepoPick;
  picked: boolean;
  locked?: boolean;
  /** Set for a path typed in: the platform it is added on when there is a choice. */
  typed?: string;
  onToggle: () => void;
}) {
  const { repo } = props;
  return (
    <label className={`dialog-row${props.picked ? " is-picked" : ""}`}>
      <input
        type="checkbox"
        className="sr-only"
        checked={props.picked}
        onChange={props.onToggle}
        aria-label={
          props.typed === undefined
            ? repo.fullName
            : `Add ${repo.fullName}${props.typed && ` on ${props.typed}`}`
        }
      />
      <PlatformMark platform={repo.platform} />
      <span className="dialog-row-label">
        {props.typed !== undefined ? (
          <span className="picker-name">
            Add <span className="strong">{repo.fullName}</span>
          </span>
        ) : (
          <span className="picker-name">{repo.fullName}</span>
        )}
        {props.locked && <Lock size={12} className="picker-lock" aria-label="Private" />}
      </span>
      {props.picked && <Check size={16} className="dialog-row-mark" aria-hidden="true" />}
    </label>
  );
}
