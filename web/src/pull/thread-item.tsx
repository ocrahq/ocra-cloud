import History from "lucide-react/icons/history";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import {
  MAX_THREAD_REPLY_CHARS,
  type ReviewThreadView,
  type ThreadSuggestion,
} from "../../../src/shared/index.js";
import { OcraLogo } from "../eyes.js";
import { ago } from "../format.js";
import { KeyCaps } from "../shortcuts/keys.js";
import { splitPath } from "./diff.js";
import { FileTypeIcon } from "./file-icon.js";
import { SuggestionText } from "./suggestion.js";
import { readComment, ThreadBody, ThreadEvidence } from "./thread-body.js";

const lines = (start: number | null, end: number) =>
  start === null || start === end ? `line ${end}` : `lines ${start}–${end}`;

function Suggestion(props: {
  s: ThreadSuggestion;
  picked: boolean;
  /** Why it cannot be picked now, though it could be applied. */
  blocked: string | null;
  toggle: () => void;
}) {
  const { s } = props;
  return (
    <div className="thread-suggestion">
      <SuggestionText text={s.replacement} />
      {s.applied ? (
        <span className="badge badge-ok">Applied</span>
      ) : (
        <label className="thread-apply" title={props.blocked ?? undefined}>
          <input
            type="checkbox"
            disabled={!s.applicable || props.blocked !== null}
            checked={props.picked}
            onChange={props.toggle}
          />
          <span className={s.applicable ? "" : "subtle"}>
            {s.applicable
              ? `Apply to ${lines(s.startLine, s.endLine)}`
              : "Outdated: these lines changed since"}
          </span>
        </label>
      )}
    </div>
  );
}

type ItemProps = {
  t: ReviewThreadView;
  picked: string[];
  blocked: string | null;
  toggle: (id: string) => void;
};

/** A reply this page sent and the platform has not been read back with yet. */
const isSending = (id: string) => id.startsWith("sending:");

function Comment(
  props: ItemProps & {
    c: ReviewThreadView["comments"][number];
    action?: ReactNode;
  },
) {
  const { c } = props;
  const said = readComment(c.body);
  return (
    <div
      className={`thread-comment${isSending(c.id) ? " is-sending" : ""}`}
      aria-busy={isSending(c.id) || undefined}
    >
      {said.head ? (
        <OcraLogo size={24} className="thread-avatar" />
      ) : (
        <span className="avatar thread-avatar" aria-hidden="true">
          {(c.author ?? (isSending(c.id) ? "Y" : "?")).slice(0, 1).toUpperCase()}
        </span>
      )}
      <div className="thread-said">
        <div className="thread-comment-head">
          <div>
            <span className="strong">{c.author ?? (isSending(c.id) ? "You" : "Someone")}</span>
            {c.createdAt && <span className="subtle small"> {ago(c.createdAt)}</span>}
            {isSending(c.id) && <span className="subtle small"> sending…</span>}
          </div>
          {props.action}
        </div>
        <ThreadBody said={said} />
        {c.suggestions.map((s) => (
          <Suggestion
            key={s.id}
            s={s}
            picked={props.picked.includes(s.id)}
            blocked={props.picked.includes(s.id) ? null : props.blocked}
            toggle={() => props.toggle(s.id)}
          />
        ))}
        <ThreadEvidence said={said} />
      </div>
    </div>
  );
}

function Comments(props: ItemProps & { firstAction?: ReactNode }) {
  return props.t.comments.map((c, i) => (
    <Comment key={c.id} {...props} c={c} action={i === 0 ? props.firstAction : undefined} />
  ));
}

/**
 * A reply to the thread. It shows in the thread the moment it is sent; the
 * box keeps the words while closed, and gets them back if the platform refuses.
 */
function Reply(props: { send: (body: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  if (!open) {
    return (
      <div className="thread-foot">
        <button type="button" className="thread-reply-field" onClick={() => setOpen(true)}>
          {body.trim() ? "Continue reply…" : "Reply…"}
        </button>
      </div>
    );
  }
  const send = async () => {
    const words = body.trim();
    if (!words) return;
    setBody("");
    setOpen(false);
    if (!(await props.send(words))) {
      setBody(words);
      setOpen(true);
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void send();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };
  return (
    <div className="stack-tight thread-foot">
      <textarea
        className="input"
        aria-label="Reply"
        aria-keyshortcuts="Control+Enter Meta+Enter Escape"
        rows={3}
        maxLength={MAX_THREAD_REPLY_CHARS}
        value={body}
        // biome-ignore lint/a11y/noAutofocus: the box opens because the person asked to reply
        autoFocus
        onFocus={(e) => e.currentTarget.setSelectionRange(body.length, body.length)}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="row-gap">
        <Tooltip>
          <TooltipTrigger render={<Button size="sm" disabled={!body.trim()} onClick={send} />}>
            Send reply
          </TooltipTrigger>
          <TooltipPopup>
            Send reply
            <KeyCaps keys="Mod+Enter" className="tip-key" />
          </TooltipPopup>
        </Tooltip>
        <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Where(props: { t: ReviewThreadView }) {
  const { dir, name } = splitPath(props.t.path);
  return (
    <span className="thread-where mono small" title={props.t.path}>
      <FileTypeIcon name={name} />
      <span className="thread-path">
        <span className="subtle">{dir}</span>
        {name}
        {props.t.line !== null && <span className="subtle">:{props.t.line}</span>}
      </span>
    </span>
  );
}

/** A thread's first comment in one line: ocra's finding title, else its first words. */
function gist(t: ReviewThreadView): string {
  const first = t.comments[0];
  if (!first) return "";
  const said = readComment(first.body);
  const line = said.head?.title ?? said.text.split("\n", 1)[0] ?? "";
  return line.replace(/\*\*|`/g, "");
}

/** One review thread: where it is, its comments and suggestions, a reply, and its resolve switch. */
export function ThreadItem(
  props: ItemProps & {
    /** Drawn under its own line, where naming the file and line again says nothing. */
    onLine?: boolean;
    /** One line in the index above the diff, opening in place: the diff carries it in full. */
    indexed?: boolean;
    resolve: () => void;
    /** Sends a reply as the user; true once the platform took it. */
    reply: (body: string) => Promise<boolean>;
  },
) {
  const { t } = props;
  const marks = (
    <>
      {t.outdated && (
        <Status tone="quiet" icon={History}>
          Outdated
        </Status>
      )}
      {t.resolved && <Status tone="ok">Resolved</Status>}
    </>
  );
  const resolve = t.canResolve && (
    <Button variant="outline" size="sm" className="thread-resolve" onClick={props.resolve}>
      {t.resolved ? "Reopen" : "Resolve"}
    </Button>
  );
  const inlineAction = props.onLine && !t.resolved && !t.outdated && t.comments.length > 0;
  const body = t.resolved ? null : (
    <>
      <Comments {...props} firstAction={inlineAction ? resolve : undefined} />
      <Reply send={props.reply} />
    </>
  );
  if (props.indexed) {
    return (
      <li className={`thread-row${t.resolved ? " is-resolved" : ""}`}>
        <details>
          <summary>
            <span className="fold" aria-hidden="true" />
            <Where t={t} />
            <span className="thread-gist">{gist(t)}</span>
            {t.comments.length > 1 && <span className="subtle small">{t.comments.length}</span>}
            {marks}
          </summary>
          <div className="thread-row-body">{body ?? <Comments {...props} />}</div>
        </details>
        {resolve}
      </li>
    );
  }
  return (
    <li className={`thread-card${t.resolved ? " is-resolved" : ""}`}>
      {!inlineAction && (
        <div className="thread-head">
          {props.onLine ? <span className="grow" /> : <Where t={t} />}
          {marks}
          {resolve}
        </div>
      )}
      {t.resolved ? (
        <details className="thread-folded">
          <summary className="subtle small">
            <span className="fold" aria-hidden="true" />
            {t.comments.length} {t.comments.length === 1 ? "comment" : "comments"}
          </summary>
          <Comments {...props} />
        </details>
      ) : (
        body
      )}
    </li>
  );
}
