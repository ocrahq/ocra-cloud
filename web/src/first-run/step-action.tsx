import { Button } from "@/components/ui/button";
import { Link } from "../router.js";
import { type SetupStep, stepAfter } from "./steps.js";
import { useSetup } from "./use-setup.js";

/** The one button that does a setup step: a console page, or the platform's in a new tab. */
export function StepAction(props: { step: SetupStep; onLeave?: () => void }) {
  const { to, label, external } = props.step;
  if (!to || !label) return null;
  if (external)
    return (
      <Button
        size="sm"
        render={<a href={to} target="_blank" rel="noopener noreferrer" />}
        onClick={props.onLeave}
      >
        {label}
      </Button>
    );
  return (
    <Button size="sm" render={<Link to={to} />}>
      {label}
    </Button>
  );
}

/**
 * The setup step that follows the one a page has just done, for that page to
 * offer in place: nothing once setup is over or when the next step has no button.
 */
export function NextSetupStep(props: { hosted: boolean; after: SetupStep["key"] }) {
  const setup = useSetup(props.hosted);
  const next = setup && stepAfter(setup.steps, props.after);
  return next ? <StepAction step={next} /> : null;
}
