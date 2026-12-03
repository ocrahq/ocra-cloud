import Braces from "lucide-react/icons/braces";
import ChevronRight from "lucide-react/icons/chevron-right";
import FileText from "lucide-react/icons/file-text";
import FolderTree from "lucide-react/icons/folder-tree";
import ShieldAlert from "lucide-react/icons/shield-alert";
import Tag from "lucide-react/icons/tag";
import { type SubmitEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  CodePlatformKind,
  LearningChangeView,
  LearningView,
} from "../../../src/shared/index.js";
import { api, why } from "../api.js";
import { Dialog, FieldRow, SwitchRow } from "../dialog.js";
import { listOf } from "../form.js";
import { useAction } from "../ui.js";

// A learning added or changed in the console: committed as the user on a
// new branch opened as a pull request, or on the default branch when asked.

const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MAX_BODY = 4000;

/** A file name from a title: lowercase words joined by hyphens. */
export function idFrom(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function LearningForm(props: {
  platform: CodePlatformKind;
  repo: string;
  branch: string;
  learning?: LearningView | undefined;
  done: (change: LearningChangeView | null) => void;
}) {
  const l = props.learning;
  const [title, setTitle] = useState(l?.title ?? "");
  const [id, setId] = useState("");
  const [paths, setPaths] = useState(l?.paths.join(", ") ?? "");
  const [symbols, setSymbols] = useState(l?.symbols.join(", ") ?? "");
  const [keywords, setKeywords] = useState(l?.keywords.join(", ") ?? "");
  const [critical, setCritical] = useState(l?.critical ?? false);
  const [body, setBody] = useState(l?.body ?? "");
  const [direct, setDirect] = useState(false);
  const [more, setMore] = useState(Boolean(l && (l.symbols.length || l.keywords.length)));
  const fileId = l ? l.id : id || idFrom(title);

  const save = useAction(() =>
    api<LearningChangeView>("/learnings", {
      method: "POST",
      body: JSON.stringify({
        platform: props.platform,
        repo: props.repo,
        id: fileId,
        direct,
        expected: l?.blobId ?? null,
        learning: {
          title: title.trim(),
          paths: listOf(paths) ?? [],
          symbols: listOf(symbols) ?? [],
          keywords: listOf(keywords) ?? [],
          critical,
          ...(l?.source
            ? { source: { kind: l.source.kind, ...(l.source.ref ? { ref: l.source.ref } : {}) } }
            : { source: { kind: "manual" } }),
          ...(l ? { created: l.created } : {}),
          body: body.trim(),
        },
      }),
    }),
  );
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const change = await save.run();
    if (change) props.done(change);
  };
  const ready = title.trim() !== "" && ID.test(fileId) && listOf(paths) && body.trim() !== "";
  const close = () => props.done(null);

  return (
    <Dialog
      title={l ? "Edit learning" : "New learning"}
      onClose={close}
      onSubmit={submit}
      foot={
        <>
          <label className="check small grow">
            <input type="checkbox" checked={direct} onChange={(e) => setDirect(e.target.checked)} />
            Commit to <span className="mono">{props.branch}</span>
          </label>
          <Button type="button" variant="destructive-outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={save.busy} disabled={save.busy || !ready}>
            {direct ? "Commit" : "Open pull request"}
          </Button>
        </>
      }
    >
      <div className="review-field learning-field">
        <input
          className="learning-title"
          aria-label="Title"
          maxLength={200}
          placeholder="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          aria-label="What a reviewer should know"
          placeholder="What a reviewer should know, in Markdown"
          maxLength={MAX_BODY}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        {body.length > MAX_BODY * 0.8 && (
          <span className="review-field-foot">
            {body.length.toLocaleString()} / {MAX_BODY.toLocaleString()}
          </span>
        )}
      </div>
      <div className="dialog-rows is-card">
        <FieldRow
          icon={FolderTree}
          label="Applies to"
          mono
          placeholder="src/refunds/**"
          value={paths}
          onChange={setPaths}
        />
        <SwitchRow
          icon={ShieldAlert}
          label="Critical"
          title="Always given to a change it applies to, whatever the budget"
          checked={critical}
          onChange={setCritical}
        />
        {more ? (
          <>
            <FieldRow
              icon={Braces}
              label="Symbols"
              mono
              placeholder="refundPartial"
              value={symbols}
              onChange={setSymbols}
            />
            <FieldRow
              icon={Tag}
              label="Keywords"
              placeholder="chargeback, captured"
              value={keywords}
              onChange={setKeywords}
            />
            {!l && (
              <FieldRow
                icon={FileText}
                label="File"
                mono
                maxLength={80}
                placeholder={idFrom(title) || "refund-cap"}
                suffix=".md"
                value={id}
                onChange={setId}
              />
            )}
          </>
        ) : (
          <button type="button" className="dialog-row" onClick={() => setMore(true)}>
            <ChevronRight size={16} aria-hidden="true" />
            <span className="dialog-row-label">More</span>
          </button>
        )}
      </div>
      {save.error !== null && (
        <p className="error m-0" role="alert">
          Could not send it: {why(save.error)}.
        </p>
      )}
    </Dialog>
  );
}
