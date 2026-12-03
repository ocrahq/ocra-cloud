import { useState } from "react";
import {
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
} from "@/components/ui/menu";
import type {
  CodePlatformKind,
  MergeMethod,
  PullActionOutcome,
  PullFilesView,
} from "../../../src/shared/index.js";
import { methodLabels } from "./merge-method.js";
import { MergeNow } from "./merge-now.js";
import { MergeWhenReady } from "./merge-when-ready.js";

/**
 * Merging in one place, behind one button: merge now, or merge when ready
 * while something is known to be in the way. The method and the other of
 * the two are in the menu beside it, and the method is named under it.
 */
export function MergeCard(props: {
  data: PullFilesView;
  pull: { platform: CodePlatformKind; repo: string; number: number };
  /** Whether it can merge now, as far as its readiness says. */
  ready: boolean;
  /** Whether its readiness names something in the way. */
  unmet: boolean;
  /** Whether it conflicts with its base: merge now waits until that is resolved. */
  conflicts: boolean;
  /** Whether more than one step stands before the merge: arming it is not the next thing to do. */
  far: boolean;
  onDone: (o: PullActionOutcome) => void;
}) {
  const { data, pull } = props;
  const label = methodLabels(pull.platform);
  const [method, setMethod] = useState<MergeMethod>(data.mergeMethods[0] ?? "merge");
  const [picked, setPicked] = useState<"now" | "wait" | null>(null);
  const now = (picked ?? (props.unmet && !props.ready ? "wait" : "now")) === "now";
  const options = (
    <>
      <MenuGroup>
        <MenuGroupLabel>Merge method</MenuGroupLabel>
        <MenuRadioGroup value={method} onValueChange={(m) => setMethod(m as MergeMethod)}>
          {data.mergeMethods.map((m) => (
            <MenuRadioItem key={m} value={m} closeOnClick={false}>
              {label[m]}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuGroup>
      <MenuSeparator />
      <MenuItem onClick={() => setPicked(now ? "wait" : "now")}>
        {now ? "Merge when ready instead" : "Merge now instead"}
      </MenuItem>
    </>
  );
  if (props.far)
    return (
      <MergeWhenReady
        pull={pull}
        head={data.head}
        method={method}
        label={label}
        arm={false}
        options={options}
        compact
      />
    );
  return (
    <section className="card card-pad stack pull-merge-quiet" aria-label="Merge">
      {now && (
        <MergeNow
          data={data}
          pull={pull}
          method={method}
          primary={props.ready}
          conflicts={props.conflicts}
          options={options}
          compact={!props.ready}
          onDone={props.onDone}
        />
      )}
      <MergeWhenReady
        pull={pull}
        head={data.head}
        method={method}
        label={label}
        arm={!now}
        options={options}
        compact
      />
    </section>
  );
}
