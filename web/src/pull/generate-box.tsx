import { MenuGroup, MenuGroupLabel, MenuItem } from "@/components/ui/menu";
import type { GenerateJobView, GenerateKind } from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { givenUp } from "../auto-review/job-error.js";
import { useAction, useLoad, usePoll } from "../ui.js";

// Tests or docstrings for the head the page read, written by the server's
// runner and committed to the pull request's branch as the ocra bot. Shown
// only for a repository this account enrolled for reviews on this server.

const KIND: Record<GenerateKind, { ask: string; noun: string }> = {
  tests: { ask: "Generate unit tests", noun: "Tests" },
  docstrings: { ask: "Generate docstrings", noun: "Docstrings" },
};
const KINDS = Object.keys(KIND) as GenerateKind[];

const STATE: Record<GenerateJobView["state"], string> = {
  queued: "queued",
  running: "being written",
  done: "committed to the branch, or nothing needed adding",
  failed: "could not be written",
  superseded: "replaced by a newer request",
};

/** How often the card looks again while a request is waiting or running. */
const POLL_MS = 10_000;

type Pull = { platform: string; repo: string; number: number };
type Listing = { enrolled: boolean; jobs: GenerateJobView[] };

/** What ocra writes for this head, asked from the page's menu and followed in its rail. */
export function useGenerate(pull: Pull, head: string | undefined, on: boolean) {
  const query = new URLSearchParams({ ...pull, number: String(pull.number) }).toString();
  const { data, reload } = useLoad(
    () => (on ? api<Listing>(`/auto-review/generate?${query}`) : Promise.resolve(undefined)),
    [query, on],
  );
  const ask = useAction((kind: GenerateKind) =>
    api<{ queued: boolean }>("/auto-review/generate", {
      method: "POST",
      body: JSON.stringify({ ...pull, head, kind }),
    }),
  );
  const ofHead = (kind: GenerateKind) => data?.jobs.find((j) => j.kind === kind && j.head === head);
  const active = KINDS.some((k) => {
    const state = ofHead(k)?.state;
    return state === "queued" || state === "running";
  });
  usePoll(active, reload, POLL_MS);
  const send = async (kind: GenerateKind) => {
    if (await ask.run(kind)) reload();
  };
  return {
    enrolled: on && data?.enrolled === true,
    ofHead,
    send,
    busy: ask.busy,
    error: ask.error,
  };
}

export type Generate = ReturnType<typeof useGenerate>;

/** The menu's ways to ask for them; none for a repository not enrolled. */
export function GenerateItems(props: { generate: Generate }) {
  const g = props.generate;
  if (!g.enrolled) return null;
  return (
    <MenuGroup>
      <MenuGroupLabel>Write with ocra</MenuGroupLabel>
      {KINDS.map((kind) => (
        <MenuItem
          key={kind}
          disabled={g.busy || g.ofHead(kind) !== undefined}
          onClick={() => void g.send(kind)}
        >
          {KIND[kind].ask}
        </MenuItem>
      ))}
    </MenuGroup>
  );
}

/** Where what was asked for stands: in the rail only once something was asked for this head. */
export function GenerateStatus(props: { generate: Generate }) {
  const g = props.generate;
  const jobs = KINDS.flatMap((kind) => {
    const job = g.ofHead(kind);
    return job ? [{ kind, job }] : [];
  });
  if (!g.enrolled || (jobs.length === 0 && g.error === null)) return null;
  return (
    <section className="card card-pad stack" aria-label="Written by ocra">
      <h2 className="card-title">Written by ocra</h2>
      {jobs.map(({ kind, job }) => (
        <span
          key={kind}
          className={job.state === "failed" ? "error small" : "subtle small"}
          role="status"
        >
          {KIND[kind].noun} for this head: {STATE[job.state]}
          {job.error === "not_committed"
            ? " (the branch moved, or ocra cannot push to it)"
            : givenUp(job.error) && ` (${givenUp(job.error)?.toLowerCase()})`}
          .
        </span>
      ))}
      {jobs.some((j) => j.kind === "tests") && (
        <span className="subtle small">
          ocra does not run the tests it writes: read them before you merge.
        </span>
      )}
      {g.error !== null && (
        <p className="error" role="alert">
          Could not ask for it: {why(g.error)}.
        </p>
      )}
    </section>
  );
}
