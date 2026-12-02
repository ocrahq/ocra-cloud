import type { LucideIcon } from "lucide-react";
import Bell from "lucide-react/icons/bell";
import CalendarClock from "lucide-react/icons/calendar-clock";
import Folder from "lucide-react/icons/folder";
import GitPullRequest from "lucide-react/icons/git-pull-request";
import KeyRound from "lucide-react/icons/key-round";
import LogIn from "lucide-react/icons/log-in";
import Radio from "lucide-react/icons/radio";
import ScrollText from "lucide-react/icons/scroll-text";
import SlidersHorizontal from "lucide-react/icons/sliders-horizontal";
import Workflow from "lucide-react/icons/workflow";
import type { AuditKind } from "../../../src/shared/index.js";
import { KIND_GROUPS } from "./describe.js";

const GROUP_ICON: Record<string, LucideIcon> = {
  "Sign-in": LogIn,
  "Platforms and keys": KeyRound,
  Settings: SlidersHorizontal,
  Notifications: Bell,
  Automations: Workflow,
  "Scheduled reports": CalendarClock,
  "Automatic review": Folder,
  "Live reviews": Radio,
  "Pull requests": GitPullRequest,
};

const ICON = new Map<AuditKind, LucideIcon>(
  KIND_GROUPS.flatMap((g) => g.kinds.map(([kind]) => [kind, GROUP_ICON[g.label] ?? ScrollText])),
);

/** An event's mark: the icon of the part of the console it belongs to. */
export function AuditMark(props: { kind: AuditKind }) {
  const Icon = ICON.get(props.kind) ?? ScrollText;
  return <Icon size={14} className="audit-mark" aria-hidden="true" />;
}
