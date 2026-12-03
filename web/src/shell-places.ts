import type { LucideIcon } from "lucide-react";
import Bell from "lucide-react/icons/bell";
import BookOpen from "lucide-react/icons/book-open";
import Brain from "lucide-react/icons/brain";
import ChartColumn from "lucide-react/icons/chart-column";
import Coins from "lucide-react/icons/coins";
import Cpu from "lucide-react/icons/cpu";
import FileCog from "lucide-react/icons/file-cog";
import Flag from "lucide-react/icons/flag";
import Folder from "lucide-react/icons/folder";
import FolderGit2 from "lucide-react/icons/folder-git-2";
import GitPullRequest from "lucide-react/icons/git-pull-request";
import History from "lucide-react/icons/history";
import Inbox from "lucide-react/icons/inbox";
import KeyRound from "lucide-react/icons/key-round";
import KeySquare from "lucide-react/icons/key-square";
import Keyboard from "lucide-react/icons/keyboard";
import Lightbulb from "lucide-react/icons/lightbulb";
import ListChecks from "lucide-react/icons/list-checks";
import LogOut from "lucide-react/icons/log-out";
import Monitor from "lucide-react/icons/monitor";
import Moon from "lucide-react/icons/moon";
import Network from "lucide-react/icons/network";
import Newspaper from "lucide-react/icons/newspaper";
import Puzzle from "lucide-react/icons/puzzle";
import ScrollText from "lucide-react/icons/scroll-text";
import Settings from "lucide-react/icons/settings";
import Ship from "lucide-react/icons/ship";
import SlidersHorizontal from "lucide-react/icons/sliders-horizontal";
import Sun from "lucide-react/icons/sun";
import Terminal from "lucide-react/icons/terminal";
import UserRound from "lucide-react/icons/user-round";
import Zap from "lucide-react/icons/zap";
import type { Me } from "./api.js";
import { signOut } from "./chrome.js";
import type { CommandSection } from "./command-menu.js";
import { type Place, placeGroups, placeHome, placeTabs, type Route } from "./routes.js";
import { GO_TO } from "./shortcuts/global-keys.js";
import { DOCS } from "./site.js";
import { chooseTheme, THEMES, type ThemeChoice } from "./theme.js";

// The console's places, page icons and command menu sections.

export const PLACES: { id: Place; label: string; icon: LucideIcon }[] = [
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "reviews", label: "Reviews", icon: GitPullRequest },
  { id: "findings", label: "Findings", icon: Flag },
  { id: "repositories", label: "Repositories", icon: Folder },
  { id: "insights", label: "Insights", icon: ChartColumn },
];

// Ship mode puts pull requests first: its rail keeps them and the
// repositories, and folds the other places into More.
export const SHIP_PLACES: Place[] = ["inbox", "repositories"];
export const MORE_PLACES: Place[] = ["reviews", "findings", "insights"];
const SHIP_NAMES: Partial<Record<Place, { label: string; icon: LucideIcon }>> = {
  inbox: { label: "Pull requests", icon: GitPullRequest },
};

/** The place as the rail names it in the mode the console is in. */
export function placeAs(id: Place, ship: boolean) {
  const place = PLACES.find((p) => p.id === id);
  if (!place) return undefined;
  const renamed = ship ? SHIP_NAMES[id] : undefined;
  return renamed ? { ...place, ...renamed } : place;
}

/** The tab's name for a route: its place's name in the mode the console is in where the route is the place's first tab. */
export function routeTitle(route: Route | undefined, ship: boolean): string | undefined {
  if (!route?.tab || !route.place || route.place === "settings") return route?.tab;
  return placeHome(route.place) === route.path ? placeAs(route.place, ship)?.label : route.tab;
}

export const PAGE_ICONS: Record<string, LucideIcon> = {
  "/repositories": FolderGit2,
  "/auto-review": Zap,
  "/review-config": FileCog,
  "/release-notes": Newspaper,
  "/code-graphs": Network,
  "/learnings": Lightbulb,
  "/memory": Brain,
  "/agents": Cpu,
  "/review-settings": SlidersHorizontal,
  "/rules": ListChecks,
  "/ship": Ship,
  "/plugins": Puzzle,
  "/defaults": History,
  "/keys": KeyRound,
  "/budget": Coins,
  "/settings": UserRound,
  "/notifications": Bell,
  "/sessions": Terminal,
  "/tokens": KeySquare,
  "/audit": ScrollText,
};

/** The "g" chord that goes to a place, as the shortcuts panel writes it. */
export const goKeys = (place: Place) => {
  const go = GO_TO.find((g) => g.place === place);
  return go ? `g ${go.key}` : undefined;
};

/** A place's home page answers to its "g" key, in the menu as on the page. */
const goKey = (path: string) => {
  const go = GO_TO.find((g) => placeHome(g.place) === path);
  return go ? { key: `g ${go.key}` } : {};
};

export function commandSections(
  me: Me,
  showShortcuts: () => void,
  theme: ThemeChoice,
): CommandSection[] {
  const entries = (within: string, routes: { path: string; tab: string }[], icon?: LucideIcon) =>
    routes.map((r) => ({
      label: r.tab,
      to: r.path,
      within,
      icon: PAGE_ICONS[r.path] ?? icon ?? Settings,
      ...goKey(r.path),
    }));
  return [
    { value: "Go to", items: PLACES.flatMap((p) => entries(p.label, placeTabs(p.id, me), p.icon)) },
    ...placeGroups("settings", me).map((g) => ({
      value: `Settings: ${g.label}`,
      items: entries("Settings", g.routes),
    })),
    {
      value: "Theme",
      items: THEMES.filter((t) => t.value !== theme).map((t) => ({
        label:
          t.value === "system"
            ? "Match the system's theme"
            : `Use the ${t.label.toLowerCase()} theme`,
        icon: t.value === "dark" ? Moon : t.value === "light" ? Sun : Monitor,
        run: () => chooseTheme(t.value),
        within: "Theme",
      })),
    },
    {
      value: "Help",
      items: [
        {
          label: "Keyboard shortcuts",
          key: "?",
          icon: Keyboard,
          run: showShortcuts,
          within: "Help",
        },
        { label: "Documentation", icon: BookOpen, to: DOCS, within: "Help", external: true },
      ],
    },
    {
      value: "Account",
      items: [{ label: "Sign out", icon: LogOut, run: signOut, within: "Account" }],
    },
  ];
}
