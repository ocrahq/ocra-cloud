import type { CodePlatformKind, PullActionOutcome } from "../../../src/shared/index.js";
import { count } from "../format.js";
import { LabelsBox } from "./labels-box.js";
import { NarrowFold } from "./narrow-fold.js";
import { PeopleCard, type usePullPeople } from "./people.js";
import { ReviewersPanel } from "./reviewers.js";

type Ref = { platform: CodePlatformKind; repo: string; number: number };

/** Who reviews and owns the pull request, and its labels: one fold on a phone, after what blocks it. */
export function PullDetails(props: {
  pull: Ref;
  people: ReturnType<typeof usePullPeople>;
  rev: number;
  editable: boolean;
  onChanged: () => void;
  onLabels: (o: PullActionOutcome) => void;
}) {
  const reviewers = props.people.data?.reviewers?.length ?? 0;
  return (
    <NarrowFold
      label="Reviewers, assignees, labels"
      tag={reviewers > 0 ? count(reviewers, "reviewer") : undefined}
    >
      <PeopleCard
        pull={props.pull}
        read={props.people}
        editable={props.editable}
        onChanged={props.onChanged}
      />
      <ReviewersPanel pull={props.pull} rev={props.rev} onChanged={props.onChanged} />
      <LabelsBox pull={props.pull} onDone={props.onLabels} />
    </NarrowFold>
  );
}
