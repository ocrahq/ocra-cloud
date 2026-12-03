import type { LucideIcon } from "lucide-react";
import FileDiff from "lucide-react/icons/file-diff";
import FlaskConical from "lucide-react/icons/flask-conical";
import ListOrdered from "lucide-react/icons/list-ordered";
import { OcraLogo } from "../eyes.js";

const STARTERS: { text: string; icon: LucideIcon }[] = [
  { text: "What does this pull request change?", icon: FileDiff },
  { text: "Which finding matters most, and why?", icon: ListOrdered },
  { text: "What should I test before merging?", icon: FlaskConical },
];

/** Before the first question in a drawer: what can be asked, and from what the answer comes. */
export function ChatIntro(props: { subject: string; sharing: boolean }) {
  return (
    <div className="chat-intro">
      <OcraLogo size={40} className="chat-intro-mark" />
      <h3 className="chat-intro-title">Ask about {props.subject}</h3>
      <p className="chat-intro-text">
        {props.sharing
          ? "Answers come from ocra's review and the diff, written by your model."
          : "This account does not share findings, so answers come from the review's counts and the diff alone."}
      </p>
    </div>
  );
}

/** Suggested questions: rows of one card, each one click from being asked. */
export function Starters(props: { onAsk: (question: string) => void }) {
  return (
    <ul className="chat-starters" aria-label="Suggested questions">
      {STARTERS.map(({ text, icon: Icon }) => (
        <li key={text}>
          <button type="button" className="chat-starter" onClick={() => props.onAsk(text)}>
            <Icon size={16} aria-hidden="true" />
            {text}
          </button>
        </li>
      ))}
    </ul>
  );
}
