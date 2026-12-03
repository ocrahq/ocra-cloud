import Zap from "lucide-react/icons/zap";
import { useState } from "react";
import {
  type AutoReviewEnrolledView,
  type AutoReviewRepoView,
  type BulkEnrollView,
  type CodePlatformKind,
  MAX_BULK_ENROLL,
  MAX_BULK_ENROLL_GITLAB,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { SwitchRow } from "../dialog.js";
import { type RepoPick, RepoPicker } from "../repo-picker.js";
import { useAction } from "../ui.js";
import type { Enrolled } from "./enroll-results.js";

// Adding repositories to auto review from the picker. The ones the platform
// lists go in bulk, a few per request as the server takes them; one typed
// by its path is added alone, so its webhook's setup can be shown.

export type Added = AutoReviewEnrolledView;

const EACH: Record<CodePlatformKind, number> = {
  github: MAX_BULK_ENROLL,
  gitlab: MAX_BULK_ENROLL_GITLAB,
};

const chunks = <T,>(items: readonly T[], each: number) =>
  Array.from({ length: Math.ceil(items.length / each) }, (_, i) =>
    items.slice(i * each, (i + 1) * each),
  );

export function AddRepos(props: {
  platforms: readonly CodePlatformKind[];
  enrolled: readonly AutoReviewRepoView[];
  onClose: () => void;
  /** What became of the listed repositories, as far as the adding got. */
  onEnrolled: (results: Enrolled[]) => void;
  onTyped: (a: Added) => void;
}) {
  const [automatic, setAutomatic] = useState(false);
  const add = useAction(async (picks: RepoPick[]) => {
    const done: Enrolled[] = [];
    try {
      for (const platform of props.platforms) {
        const names = picks.filter((p) => p.listed && p.platform === platform);
        for (const part of chunks(names, EACH[platform])) {
          const answer = await api<BulkEnrollView>("/auto-review/repos/bulk", {
            method: "POST",
            body: JSON.stringify({
              platform,
              fullNames: part.map((p) => p.fullName),
              automatic,
            }),
          });
          done.push(...answer.results.map((result) => ({ platform, result })));
        }
      }
      for (const p of picks.filter((p) => !p.listed)) {
        props.onTyped(
          await api<Added>("/auto-review/repos", {
            method: "POST",
            body: JSON.stringify({ platform: p.platform, fullName: p.fullName, automatic }),
          }),
        );
      }
    } finally {
      // A part that failed leaves the earlier parts enrolled: show them.
      if (done.length > 0) props.onEnrolled(done);
    }
    return true;
  });
  return (
    <RepoPicker
      platforms={props.platforms}
      taken={props.enrolled}
      busy={add.busy}
      error={add.error ? `Could not add them all: ${why(add.error)}.` : null}
      options={
        <div className="dialog-rows is-card">
          <SwitchRow
            icon={Zap}
            label="Review automatically"
            title="Review each one as it opens or gains commits"
            checked={automatic}
            onChange={setAutomatic}
          />
        </div>
      }
      onClose={props.onClose}
      onAdd={async (picks) => {
        if (await add.run(picks)) props.onClose();
      }}
    />
  );
}
