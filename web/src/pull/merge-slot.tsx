import type {
  CodePlatformKind,
  MergeQueueView,
  PullActionOutcome,
  PullFilesView,
  PullReadinessView,
} from "../../../src/shared/index.js";
import { MERGE_ID } from "./commands.js";
import { MergeCard } from "./merge-card.js";
import { QueueBox } from "./queue-box.js";
import { conflicts, type NextStep } from "./status.js";

type Pull = { platform: CodePlatformKind; repo: string; number: number };

/** Where an open pull request is merged or queued: under the readiness it follows from. */
export function MergeSlot(props: {
  data: PullFilesView;
  pull: Pull;
  readiness: PullReadinessView | undefined;
  queue: { data: MergeQueueView | undefined; loading: boolean; reload: () => void };
  step: NextStep | null;
  rev?: number | undefined;
  onDone: (what: "Merge" | "Merge queue", o: PullActionOutcome) => void;
  onLeft: () => void;
}) {
  const { data, readiness, queue } = props;
  const unmet = readiness?.items.filter((i) => i.state === "unmet") ?? [];
  return (
    <div id={MERGE_ID} className="pull-merge">
      {queue.data?.enabled ? (
        <QueueBox
          view={queue.data}
          pull={props.pull}
          head={data.head}
          primary={props.step === "merge"}
          unmet={readiness?.ready === "unmet"}
          onDone={(o) => props.onDone("Merge queue", o)}
          reload={queue.reload}
          onLeft={props.onLeft}
        />
      ) : (
        !queue.loading &&
        data.mergeMethods.length > 0 && (
          <MergeCard
            data={data}
            pull={props.pull}
            ready={props.step === "merge"}
            unmet={readiness?.ready === "unmet"}
            conflicts={conflicts(readiness)}
            far={unmet.length > 1 || unmet.some((i) => i.kind === "draft")}
            rev={props.rev}
            onDone={(o) => props.onDone("Merge", o)}
          />
        )
      )}
    </div>
  );
}
