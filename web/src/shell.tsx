import type { LucideIcon } from "lucide-react";
import BookOpen from "lucide-react/icons/book-open";
import Ellipsis from "lucide-react/icons/ellipsis";
import PanelLeftClose from "lucide-react/icons/panel-left-close";
import PanelLeftOpen from "lucide-react/icons/panel-left-open";
import Settings from "lucide-react/icons/settings";
import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Menu, MenuLinkItem, MenuPopup, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { CodePlatformKind } from "../../src/shared/index.js";
import type { Me } from "./api.js";
import { AccountMenu, focusBackForKeys } from "./chrome.js";
import { CommandMenu } from "./command-menu.js";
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
import {
  commandSections,
  goKeys,
  MORE_PLACES,
  PAGE_ICONS,
  PLACES,
  placeAs,
  routeTitle,
  SHIP_PLACES,
} from "./shell-places.js";
import { ShipSetup } from "./ship/setup.js";
import { useShip } from "./ship/state.js";
import { ModeSwitch, ModeWave, modeClasses } from "./ship/switch.js";
import { useGlobalKeys } from "./shortcuts/global-keys.js";
import { KeyCaps } from "./shortcuts/keys.js";
import { ShortcutsDrawer } from "./shortcuts/shortcuts-drawer.js";
import { DOCS } from "./site.js";
import { stored, useStored } from "./stored.js";
import { useThemeChoice } from "./theme.js";
import { NamedByBar } from "./ui.js";

export { routeTitle };

// The signed-in frame: the icon rail of places on the ground, and the open
// page on a panel beside it, headed by where it is and its place's tabs.

function NavIcon(props: { icon: LucideIcon; size: number }) {
  const Icon = props.icon;
  return <Icon className="nav-icon" size={props.size} aria-hidden="true" />;
}

// Below this width the rail is a row across the top (shell.css).
const RAIL_ROW = "(max-width: 760px)";
const RAIL_OPEN = stored("ocra.rail");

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

/** Names an icon-only control in the collapsed rail or phone row; an open rail shows its labels and needs tips only for keys. */
function RailTip(props: {
  label: string;
  keys?: string | undefined;
  open?: boolean;
  children: ReactElement;
}) {
  const row = useRailRow();
  if (!row && props.open && !props.keys) return props.children;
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

function RailLink(props: {
  to: string;
  label: string;
  on: boolean;
  open: boolean;
  icon: LucideIcon;
  keys: string | undefined;
  extra?: string;
}) {
  return (
    <RailTip label={props.label} keys={props.keys} open={props.open}>
      <Link
        to={props.to}
        className={`rail-link${props.on ? " on" : ""}${props.extra ? ` ${props.extra}` : ""}`}
        current={props.on}
        label={props.label}
      >
        <NavIcon icon={props.icon} size={20} />
        <span className="rail-label">{props.label}</span>
      </Link>
    </RailTip>
  );
}

/** Ship mode's last place: the places its rail leaves out, in a menu. */
function MorePlaces(props: { place: Place | undefined; row: boolean; open: boolean }) {
  const on = props.place !== undefined && MORE_PLACES.includes(props.place);
  return (
    <Menu>
      <RailTip label="More" open={props.open}>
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
  const [open, setOpen] = useStored(
    RAIL_OPEN,
    (v) => v === "1",
    (v) => (v ? "1" : null),
  );
  const nav = useRef<HTMLElement>(null);
  useHoverGlide(nav, ".rail-link");
  const { ship } = props.ship;
  const places = ship ? SHIP_PLACES : PLACES.map((p) => p.id);
  const toggleLabel = open ? "Collapse sidebar" : "Expand sidebar";
  return (
    <TooltipProvider delay={300}>
      <div className={`rail-slot${open ? " is-open" : ""}`}>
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
                  open={open}
                  icon={p.icon}
                  keys={goKeys(id)}
                />
              )
            );
          })}
          {ship && <MorePlaces place={props.place} row={row} open={open} />}
          <span className="rail-gap" />
          <FeedBell
            tip={(label, control) => (
              <RailTip label={label} open={open}>
                {control}
              </RailTip>
            )}
          />
          <RailTip label="Documentation" open={open}>
            <a
              className="rail-link rail-secondary"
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
            open={open}
            icon={Settings}
            keys={goKeys("settings")}
            extra="rail-secondary"
          />
          <RailTip label={toggleLabel} open={open}>
            <button
              type="button"
              className="rail-link rail-toggle"
              aria-label={toggleLabel}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <NavIcon icon={open ? PanelLeftClose : PanelLeftOpen} size={20} />
              <span className="rail-label">Collapse</span>
            </button>
          </RailTip>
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
      <div className="pagebar-inner">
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
      </div>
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
