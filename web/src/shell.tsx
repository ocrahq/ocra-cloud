import type { LucideIcon } from "lucide-react";
import Bell from "lucide-react/icons/bell";
import BookOpen from "lucide-react/icons/book-open";
import Brain from "lucide-react/icons/brain";
import ChartColumn from "lucide-react/icons/chart-column";
import Coins from "lucide-react/icons/coins";
import Cpu from "lucide-react/icons/cpu";
import Ellipsis from "lucide-react/icons/ellipsis";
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
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Menu, MenuLinkItem, MenuPopup, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { CodePlatformKind } from "../../src/shared/index.js";
import type { Me } from "./api.js";
import { AccountMenu, focusBackForKeys, signOut } from "./chrome.js";
import { CommandMenu, type CommandSection } from "./command-menu.js";
import { EyesMark } from "./eyes.js";
import { useHoverGlide, usePickedGlide } from "./glide.js";
import { QueueNav } from "./inbox/queue-nav.js";
import { FeedBell } from "./notifications/feed.js";
import { pullNumber } from "./platform-names.js";
import { Link } from "./router.js";
import {
  matchRoute,
  type Place,
  placeGroups,
  placeHome,
  placeTabs,
  type Route,
  tabOn,
} from "./routes.js";
import { ShipSetup } from "./ship/setup.js";
import { useShip } from "./ship/state.js";
import { ModeSwitch, ModeWave, modeClasses } from "./ship/switch.js";
import { GO_TO, useGlobalKeys } from "./shortcuts/global-keys.js";
import { KeyCaps } from "./shortcuts/keys.js";
import { ShortcutsDrawer } from "./shortcuts/shortcuts-drawer.js";
import { DOCS } from "./site.js";
import { chooseTheme, THEMES, type ThemeChoice, useThemeChoice } from "./theme.js";
import { NamedByBar } from "./ui.js";

// The signed-in frame: the icon rail of places on the ground, and the open
// page on a panel beside it, headed by where it is and its place's tabs.

const PLACES: { id: Place; label: string; icon: LucideIcon }[] = [
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "reviews", label: "Reviews", icon: GitPullRequest },
  { id: "findings", label: "Findings", icon: Flag },
  { id: "repositories", label: "Repositories", icon: Folder },
  { id: "insights", label: "Insights", icon: ChartColumn },
];

// Ship mode puts pull requests first: its rail keeps them and the
// repositories, and folds the other places into More.
const SHIP_PLACES: Place[] = ["inbox", "repositories"];
const MORE_PLACES: Place[] = ["reviews", "findings", "insights"];
const SHIP_NAMES: Partial<Record<Place, { label: string; icon: LucideIcon }>> = {
  inbox: { label: "Pull requests", icon: GitPullRequest },
};

/** The place as the rail names it in the mode the console is in. */
function placeAs(id: Place, ship: boolean) {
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

const PAGE_ICONS: Record<string, LucideIcon> = {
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

function NavIcon(props: { icon: LucideIcon; size: number }) {
  const Icon = props.icon;
  return <Icon className="nav-icon" size={props.size} aria-hidden="true" />;
}

// Below this width the rail is a row across the top (shell.css).
const RAIL_ROW = "(max-width: 760px)";

function useRailRow(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(RAIL_ROW);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(RAIL_ROW).matches,
  );
}

/** Names an icon-only control in the phone's row of places; on the side rail, which names its own as it opens, it tells only a place's keys. */
function RailTip(props: { label: string; keys?: string | undefined; children: ReactElement }) {
  const row = useRailRow();
  if (!row && !props.keys) return props.children;
  return (
    <Tooltip>
      <TooltipTrigger render={props.children} />
      <TooltipPopup side={row ? "bottom" : "right"} sideOffset={8}>
        {props.label}
        {props.keys && <KeyCaps keys={props.keys} className="tip-key" />}
      </TooltipPopup>
    </Tooltip>
  );
}

/** The "g" chord that goes to a place, as the shortcuts panel writes it. */
const goKeys = (place: Place) => {
  const go = GO_TO.find((g) => g.place === place);
  return go ? `g ${go.key}` : undefined;
};

function RailLink(props: {
  to: string;
  label: string;
  on: boolean;
  icon: LucideIcon;
  keys: string | undefined;
}) {
  return (
    <RailTip label={props.label} keys={props.keys}>
      <Link
        to={props.to}
        className={`rail-link${props.on ? " on" : ""}`}
        current={props.on}
        label={props.label}
      >
        <NavIcon icon={props.icon} size={20} />
        <span className="rail-label">{props.label}</span>
      </Link>
    </RailTip>
  );
}

/** A link clicked with the pointer gives up focus, so the rail closes once the pointer leaves; the keyboard keeps it open. */
function useReleaseOnClick(nav: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const release = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (e.detail > 0 && link && el.contains(link)) link.blur();
    };
    el.addEventListener("click", release);
    return () => el.removeEventListener("click", release);
  }, [nav]);
}

/** Ship mode's last place: the places its rail leaves out, in a menu. */
function MorePlaces(props: { place: Place | undefined; row: boolean }) {
  const on = props.place !== undefined && MORE_PLACES.includes(props.place);
  return (
    <Menu>
      <RailTip label="More">
        <MenuTrigger className={`rail-link${on ? " on" : ""}`} aria-label="More">
          <NavIcon icon={Ellipsis} size={20} />
          <span className="rail-label">More</span>
        </MenuTrigger>
      </RailTip>
      <MenuPopup
        side={props.row ? "bottom" : "right"}
        align="start"
        sideOffset={8}
        finalFocus={focusBackForKeys}
      >
        {MORE_PLACES.map((id) => {
          const p = placeAs(id, true);
          if (!p) return null;
          const keys = goKeys(id);
          return (
            <MenuLinkItem key={id} render={<Link to={placeHome(id)} />}>
              <NavIcon icon={p.icon} size={16} />
              <span className="grow">{p.label}</span>
              {keys && <KeyCaps keys={keys} className="menu-key" />}
            </MenuLinkItem>
          );
        })}
      </MenuPopup>
    </Menu>
  );
}

function Rail(props: { me: Me; place: Place | undefined; ship: ReturnType<typeof useShip> }) {
  const row = useRailRow();
  const nav = useRef<HTMLElement>(null);
  useHoverGlide(nav, ".rail-link");
  useReleaseOnClick(nav);
  const { ship } = props.ship;
  const places = ship ? SHIP_PLACES : PLACES.map((p) => p.id);
  return (
    <TooltipProvider delay={300}>
      <div className="rail-slot">
        <nav className="rail glide" aria-label="Console" ref={nav}>
          {props.me.autoReview ? (
            <ModeSwitch ship={ship} setUp={props.ship.settings?.setUp} row={row} />
          ) : (
            <Link to="/" className="rail-brand" label="ocra">
              <EyesMark size={20} />
              <span className="rail-label">ocra</span>
            </Link>
          )}
          {places.map((id) => {
            const p = placeAs(id, ship);
            return (
              p && (
                <RailLink
                  key={id}
                  to={placeHome(id)}
                  label={p.label}
                  on={props.place === id}
                  icon={p.icon}
                  keys={goKeys(id)}
                />
              )
            );
          })}
          {ship && <MorePlaces place={props.place} row={row} />}
          <span className="rail-gap" />
          <FeedBell tip={(label, control) => <RailTip label={label}>{control}</RailTip>} />
          <RailTip label="Documentation">
            <a
              className="rail-link"
              href={DOCS}
              target="_blank"
              rel="noreferrer"
              aria-label="Documentation"
            >
              <NavIcon icon={BookOpen} size={20} />
              <span className="rail-label">Documentation</span>
            </a>
          </RailTip>
          <RailLink
            to={placeHome("settings")}
            label="Settings"
            on={props.place === "settings"}
            icon={Settings}
            keys={goKeys("settings")}
          />
          <AccountMenu me={props.me} compact side={row ? "bottom" : "right"} />
        </nav>
      </div>
    </TooltipProvider>
  );
}

/** A grouped place's pages down the side of the panel (a scrolling row on a phone). */
function SideNav(props: { me: Me; place: Place; label: string; path: string }) {
  const nav = useRef<HTMLElement>(null);
  // On a phone the nav is one scrolling row: keep the open page's link in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again when the open page changes
  useEffect(() => {
    const el = nav.current;
    const on = el?.querySelector<HTMLElement>(".side-link.on");
    if (!el || !on || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [props.path]);
  useHoverGlide(nav, ".side-link");
  return (
    <nav className="side-nav glide" aria-label={props.label} ref={nav}>
      {placeGroups(props.place, props.me).map((g) => (
        <div key={g.label} className="side-group">
          <div className="quiet-label">{g.label}</div>
          {g.routes.map((r) => {
            const on = tabOn(r.path, props.path);
            return (
              <Link key={r.path} to={r.path} className={`side-link${on ? " on" : ""}`} current={on}>
                <NavIcon icon={PAGE_ICONS[r.path] ?? Settings} size={16} />
                {r.tab}
                {r.path === "/ship" && <span className="settings-beta">Beta</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** A pull request as the bar names it: its repository's own name and its number. */
function pullCrumb(path: string): string {
  const [platform, repo = "", number = ""] = matchRoute(path)?.params ?? [];
  return `${repo} ${pullNumber(platform as CodePlatformKind, number)}`;
}

/** The bar over the page: the place, and its tabs when it has more than one. */
function PageBar(props: { me: Me; route: Route | undefined; path: string; ship: boolean }) {
  const id = props.route?.place;
  const place = id ? placeAs(id, props.ship) : undefined;
  const tabs =
    place && !placeGroups(place.id, props.me).length ? placeTabs(place.id, props.me) : [];
  const pull = props.route?.path.startsWith("/pull/") === true;
  // In Ship mode the inbox is the place's own page, named by the place.
  const tab = props.ship && props.route?.path === "/" ? place?.label : props.route?.tab;
  const here = tab ?? props.route?.crumb ?? (pull ? pullCrumb(props.path) : undefined);
  const settings = props.route?.place === "settings";
  // A page under a place leads back to it; the place's own pages only name it.
  const under = place && !tab && here !== undefined;
  return (
    <header className="pagebar">
      {under ? (
        <Link to={placeHome(place.id)} className="crumb crumb-link">
          {place.label}
        </Link>
      ) : (
        <span className="crumb">{settings ? "Settings" : (place?.label ?? "ocra")}</span>
      )}
      {here && here !== place?.label && (
        <>
          <span className="crumb-sep" aria-hidden="true" />
          <span className="crumb-here">{here}</span>
        </>
      )}
      <span className="spacer" />
      {pull && <QueueNav path={props.path} />}
      {tabs.length > 1 && (
        <PlaceTabs label={place?.label}>
          {tabs.map((t) => (
            <Link
              key={t.path}
              to={t.path}
              className={`place-tab${tabOn(t.path, props.path) ? " on" : ""}`}
              current={tabOn(t.path, props.path)}
            >
              {t.tab}
            </Link>
          ))}
        </PlaceTabs>
      )}
    </header>
  );
}

function PlaceTabs(props: { label: string | undefined; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  usePickedGlide(nav, ".place-tab.on");
  return (
    <nav className="place-tabs glide" aria-label={props.label} ref={nav}>
      {props.children}
    </nav>
  );
}

/** A place's home page answers to its "g" key, in the menu as on the page. */
const goKey = (path: string) => {
  const go = GO_TO.find((g) => placeHome(g.place) === path);
  return go ? { key: `g ${go.key}` } : {};
};

function commandSections(me: Me, showShortcuts: () => void, theme: ThemeChoice): CommandSection[] {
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

export function Frame(props: {
  me: Me;
  route: Route | undefined;
  path: string;
  children: ReactNode;
}) {
  const place = props.route?.place;
  const settings = place === "settings";
  // A place's own tab is named by the bar over it; settings pages keep their title.
  const named = props.route?.tab !== undefined && !settings;
  const sideNav = place !== undefined && placeGroups(place, props.me).length > 0;
  const [shortcuts, setShortcuts] = useState(false);
  const showShortcuts = () => setShortcuts(true);
  const theme = useThemeChoice();
  const ship = useShip(props.me.autoReview);
  useGlobalKeys(showShortcuts);
  return (
    <div className={`frame${modeClasses(ship.ship, ship.beat)}`}>
      <Rail me={props.me} place={props.route?.place} ship={ship} />
      <div className="panel">
        <PageBar me={props.me} route={props.route} path={props.path} ship={ship.ship} />
        <div className={sideNav ? "panel-body with-nav" : "panel-body"}>
          {sideNav && (
            <SideNav
              me={props.me}
              place={place}
              label={settings ? "Settings" : (placeAs(place, ship.ship)?.label ?? place)}
              path={props.path}
            />
          )}
          <main className="content">
            <NamedByBar.Provider value={named}>{props.children}</NamedByBar.Provider>
          </main>
        </div>
      </div>
      <CommandMenu sections={commandSections(props.me, showShortcuts, theme)} />
      {shortcuts && <ShortcutsDrawer onClose={() => setShortcuts(false)} />}
      {ship.setup && ship.settings && <ShipSetup settings={ship.settings} />}
      <ModeWave beat={ship.beat} />
    </div>
  );
}
