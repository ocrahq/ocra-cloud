import { type ReactNode, useEffect, useRef, useState } from "react";
import type { ReviewChatMessageView, ReviewChatView } from "../../../src/shared/index.js";
import { api } from "../api.js";
import { Elapsed } from "../elapsed.js";
import { count } from "../format.js";
import { Markdown } from "../markdown.js";
import { LoadError } from "../ui.js";
import { Composer } from "./composer.js";
import { ChatIntro, Starters } from "./intro.js";
import { NoModel, Refusal } from "./refusal.js";
import { askReview } from "./stream.js";

// "Ask ocra" about this review or pull request: questions answered by the
// account's own model from what the review stored and the pull request's
// diff, the answer drawn as it streams.

type Pending = { question: string; answer: string; askedAt: number };

export function ReviewChat(props: { reviewId: string; evidenceRevision?: number }) {
  const path = `/reviews/${encodeURIComponent(props.reviewId)}/chat`;
  return (
    <Chat
      key={path}
      read={path}
      ask={path}
      evidenceRevision={props.evidenceRevision ?? 0}
      subject="this review"
    />
  );
}

// Use a new choice object after every feedback change. Consent for the
// previous option never transfers, even if the same path returns on undo.
function useCandidate(path: string, revision: number, initial: ReviewChatView["focus"]) {
  const [latest, setLatest] = useState<{ revision: number; value: ReviewChatView["focus"] }>();
  useEffect(() => {
    if (!revision) return;
    let active = true;
    api<Pick<ReviewChatView, "focus">>(`${path}?only=focus`).then(
      (v) => {
        if (active) setLatest({ revision, value: v?.focus });
      },
      () => {}, // Keep the optional control hidden when it cannot be revalidated.
    );
    return () => {
      active = false;
    };
  }, [path, revision]);
  if (!revision) return initial;
  return latest?.revision === revision ? latest.value : undefined;
}

export function Chat<M extends ReviewChatMessageView>(props: {
  /** Where the conversation is read and cleared. */
  read: string;
  evidenceRevision?: number;
  /** Where a question is sent, with `extra` in its body. */
  ask: string;
  extra?: Record<string, unknown>;
  subject: string;
  /** What a question is about, chosen on a chip inside the field. */
  context?: ReactNode;
  /** The field's placeholder, saying what the question goes to. */
  placeholder?: string;
  /** What a kept question was asked about, shown over it. */
  labelOf?: (m: M) => ReactNode;
  /** Drawn open with no fold of its own, its field taking focus once read, as in a drawer. */
  bare?: boolean;
}) {
  const path = props.read;
  const [view, setView] = useState<(Omit<ReviewChatView, "messages"> & { messages: M[] }) | null>(
    null,
  );
  const [loadError, setLoadError] = useState<unknown>(null);
  const [open, setOpen] = useState(false);
  const option = useCandidate(path, props.evidenceRevision ?? 0, view?.focus);
  const [focus, setFocus] = useState<ReviewChatView["focus"]>();
  const [result, setResult] = useState("");
  const [question, setQuestion] = useState("");
  const [model, setModel] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<unknown>(null);
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const load = () => {
    setLoadError(null);
    api<Omit<ReviewChatView, "messages"> & { messages: M[] }>(path).then((v) => {
      // Drawn only from a whole conversation: a box beside the page's other reads stays empty otherwise.
      if (!Array.isArray(v?.messages) || !Array.isArray(v.models)) return;
      setView(v);
      if (v.messages.length > 0) setOpen(true);
    }, setLoadError);
  };
  useEffect(load, [path]);

  const messages = view?.messages ?? [];
  const shown = messages.length + (pending ? pending.answer.length : 0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the conversation as it grows
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [shown, open]);

  const read = view !== null;
  useEffect(() => {
    if (props.bare && read) field.current?.focus({ preventScroll: true });
  }, [props.bare, read]);

  async function ask(text = question) {
    const message = text.trim();
    if (!message || pending || !view) return;
    setError(null);
    setResult("");
    setPending({ question: message, answer: "", askedAt: Date.now() });
    try {
      const requested = focus === option && view.sharing ? option?.source : undefined;
      const body = {
        ...props.extra,
        ...(requested ? { focus: requested } : {}),
        message,
        ...(model ? { model } : {}),
      };
      const answer = await askReview<M>(
        props.ask,
        body,
        (piece) => setPending((p) => p && { ...p, answer: p.answer + piece }),
        requested
          ? (moved) =>
              setResult(
                moved
                  ? `Read first · ${requested}`
                  : "Kept the original diff order. The file was already first or could not be moved.",
              )
          : undefined,
      );
      // The thread is read again for the question as kept, with what it was about.
      setView((v) => v && { ...v, messages: [...v.messages, asked(message) as M, answer] });
      if (props.labelOf) load();
      setFocus(undefined);
      setQuestion("");
    } catch (e) {
      // The question stays in the box, to send again once what refused it is lifted.
      setQuestion(message);
      setError(e);
    } finally {
      setPending(null);
    }
  }

  async function clear() {
    setError(null);
    try {
      await api(path, { method: "DELETE" });
      setView((v) => v && { ...v, messages: [] });
    } catch (e) {
      setError(e);
    }
  }

  const asking = model ?? view?.model ?? null;
  const intro = `Questions about ${props.subject}, answered by your model`;
  const empty = messages.length === 0 && !pending;
  const body =
    loadError !== null ? (
      <LoadError what="the conversation" error={loadError} retry={load} />
    ) : (
      view && (
        <div className={props.bare ? "chat-body chat-bare" : "chat-body"}>
          {empty ? (
            <div className="chat-empty">
              {props.bare ? (
                <ChatIntro subject={props.subject} sharing={view.sharing} />
              ) : (
                !view.sharing && (
                  <p className="muted small m-0">
                    This account does not share findings, so answers come from the review's counts
                    and the pull request's diff alone.
                  </p>
                )
              )}
              {view.model && <Starters onAsk={ask} />}
            </div>
          ) : (
            <div className="chat-log" ref={log} role="log" aria-label="Conversation">
              {messages.map((m) => (
                <Message
                  key={m.id}
                  from={m.role}
                  text={m.text}
                  label={props.labelOf?.(m) ?? null}
                />
              ))}
              {pending && (
                <>
                  <Message from="user" text={pending.question} />
                  <Message
                    from="assistant"
                    text={pending.answer}
                    streamingSince={pending.askedAt}
                  />
                </>
              )}
            </div>
          )}
          {!view.model && <NoModel />}
          {error !== null && <Refusal error={error} limit={view.limit} onClear={clear} />}
          {option && view.sharing && view.model && (
            <label className="small">
              <input
                type="checkbox"
                disabled={!!pending}
                checked={focus === option}
                onChange={(e) => setFocus(e.target.checked ? option : undefined)}
              />{" "}
              Read <code>{option.source}</code> first for this question · supported in{" "}
              {option.count} earlier PRs. Only changes the order of included patches.
            </label>
          )}
          {result && (
            <p className="small muted" role="status">
              {result}
            </p>
          )}
          <Composer
            field={field}
            label={`Question about ${props.subject}`}
            placeholder={props.placeholder ?? `Ask about ${props.subject}`}
            value={question}
            onChange={setQuestion}
            onSend={() => void ask()}
            context={props.context}
            models={view.models}
            model={asking}
            onModel={setModel}
            pending={!!pending}
            {...(messages.length > 0 ? { onClear: clear } : {})}
          />
        </div>
      )
    );
  if (props.bare) return body;
  return (
    <details
      className="card chat"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="walkthrough-head">
        <span className="fold" aria-hidden="true" />
        <h2 className="walkthrough-title">Ask ocra</h2>
        <span className="walkthrough-meta subtle small">
          {messages.length > 0 ? count(messages.length, "message") : intro}
        </span>
      </summary>
      {body}
    </details>
  );
}

function Message(props: {
  from: ReviewChatMessageView["role"];
  text: string;
  label?: ReactNode;
  streamingSince?: number;
}) {
  if (props.from === "user") {
    return (
      <div className="chat-asked">
        {props.label && <span className="chat-asked-about">{props.label}</span>}
        <p className="chat-question pre-wrap">{props.text}</p>
      </div>
    );
  }
  const streaming = props.streamingSince !== undefined;
  if (streaming && props.text === "") {
    return (
      <p className="chat-thinking">
        <span className="shimmer-text">Thinking</span>
        <Elapsed since={props.streamingSince} />
      </p>
    );
  }
  return (
    <div className="chat-answer" aria-busy={streaming || undefined}>
      <Markdown text={props.text} />
      {streaming && <span className="chat-caret" aria-hidden="true" />}
    </div>
  );
}

const asked = (text: string): ReviewChatMessageView => ({
  id: `asked-${Date.now()}`,
  role: "user",
  text,
  createdAt: new Date().toISOString(),
});
