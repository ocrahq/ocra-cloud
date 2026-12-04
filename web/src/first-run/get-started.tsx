import X from "lucide-react/icons/x";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { Me } from "../api.js";
import { DoneGlyph } from "../glyphs.js";
import { anyProvider } from "../site.js";
import { stored, useStored } from "../stored.js";
import { useProviders } from "../ui.js";
import { SetupRing } from "./setup-ring.js";
import { StepAction } from "./step-action.js";
import type { SetupStep } from "./steps.js";
import { useSetup } from "./use-setup.js";

const WHY: Record<Exclude<SetupStep["key"], "key" | "review">, ReactNode> = {
  connect: "ocra reads pull requests as you, on the platform you connect.",
  choose: "The ocra Cloud app reviews only the repositories you install it on.",
  enroll: "Pick a repository and switch Automatic on: each pull request is reviewed as it opens.",
  cli: (
    <>
      <span className="cmd">npm install -g @open-cr-agent/cli</span> then{" "}
      <span className="cmd">ocra login</span>
    </>
  ),
};

function whyReview(hosted: boolean, step: SetupStep): ReactNode {
  if (!hosted)
    return (
      <>
        <span className="cmd">ocra review</span> in a repository
      </>
    );
  return step.to
    ? "Ask on an open pull request. Its findings land on it."
    : "Open a pull request in a repository under auto review. Its findings land on it.";
}

const hiddenKept = (login: string) => stored(`ocra.setup.hidden.${login}`);

/** What a new account still has to do before its pull requests get reviewed, one step at a time. */
export function GetStarted(props: { me: Me; hideable?: boolean }) {
  const setup = useSetup(props.me.autoReview);
  const providers = useProviders();
  const [hidden, setHidden] = useStored(
    hiddenKept(props.me.login),
    (raw) => raw === "1",
    (hide) => (hide ? "1" : null),
  );

  if (!setup?.now || (props.hideable && hidden)) return null;
  const { steps, now, leaving } = setup;
  const hide = () => setHidden(true);

  return (
    <section className="section card get-started" aria-labelledby="get-started-title">
      <div className="card-head">
        <h2 id="get-started-title">Set up reviews</h2>
        {props.hideable && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Hide setup"
            title="Hide setup"
            onClick={hide}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="get-started-body">
        <SetupRing done={steps.map((s) => s.done)} />
        <ol className="steps">
          {steps.map((s, i) => (
            <li
              key={s.key}
              className={`step${s.done ? " done" : ""}${s === now ? " current" : ""}`}
              aria-current={s === now ? "step" : undefined}
            >
              <span className="step-n">{s.done ? <DoneGlyph size={14} /> : i + 1}</span>
              <div className="grow">
                <div className="strong">{s.title}</div>
                {s === now && (
                  <div className="muted small">
                    {s.key === "key"
                      ? `Reviews run on your own key from ${anyProvider(providers?.length)}, and the provider bills you directly.`
                      : s.key === "review"
                        ? whyReview(props.me.autoReview, s)
                        : WHY[s.key]}
                  </div>
                )}
              </div>
              {s === now && <StepAction step={s} onLeave={leaving} />}
              {s.done && <span className="sr-only">Done</span>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
