import type { LucideIcon } from "lucide-react";
import Check from "lucide-react/icons/check";
import ChevronDown from "lucide-react/icons/chevron-down";
import Settings from "lucide-react/icons/settings";
import { useRef } from "react";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuLinkItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import type { Me } from "./api.js";
import { useHoverGlide } from "./glide.js";
import { Link } from "./router.js";
import { type Place, placeGroups, tabOn } from "./routes.js";
import { PAGE_ICONS } from "./shell-places.js";

// A grouped place's pages: a list down the side of the panel on a wide
// screen, a menu on the bar's page name on a phone (side-nav.css).

export function NavIcon(props: { icon: LucideIcon; size: number }) {
  const Icon = props.icon;
  return <Icon className="nav-icon" size={props.size} aria-hidden="true" />;
}

const Beta = (props: { path: string }) =>
  props.path === "/ship" ? <span className="settings-beta">Beta</span> : null;

export function SideNav(props: { me: Me; place: Place; label: string; path: string }) {
  const nav = useRef<HTMLElement>(null);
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
                <Beta path={r.path} />
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/**
 * The open page's name in the bar. On a phone it opens the place's pages, by
 * group, and names the open one even where a wide bar names only the place.
 */
export function SideCrumb(props: {
  me: Me;
  place: Place;
  label: string;
  here: string | undefined;
  path: string;
}) {
  const groups = placeGroups(props.place, props.me);
  const lit = groups.flatMap((g) => g.routes).find((r) => tabOn(r.path, props.path))?.tab;
  const name = props.here ?? lit;
  if (!name) return null;
  return (
    <>
      {props.here && (
        <>
          <span className="crumb-sep" aria-hidden="true" />
          <span className="crumb-here side-crumb">{props.here}</span>
        </>
      )}
      <Menu>
        <MenuTrigger
          className="crumb-here side-pick"
          aria-label={`${name}: go to another ${props.label} page`}
        >
          <span className="side-pick-name">{name}</span>
          <ChevronDown aria-hidden="true" size={14} />
        </MenuTrigger>
        <MenuPopup align="start" className="side-menu">
          {groups.map((g, i) => (
            <MenuGroup key={g.label}>
              {i > 0 && <MenuSeparator />}
              <MenuGroupLabel>{g.label}</MenuGroupLabel>
              {g.routes.map((r) => {
                const on = tabOn(r.path, props.path);
                return (
                  <MenuLinkItem
                    key={r.path}
                    render={<Link to={r.path} current={on} />}
                    className={on ? "side-menu-on" : undefined}
                  >
                    <NavIcon icon={PAGE_ICONS[r.path] ?? Settings} size={16} />
                    <span className="grow">{r.tab}</span>
                    <Beta path={r.path} />
                    {on && <Check aria-hidden="true" className="side-menu-check" />}
                  </MenuLinkItem>
                );
              })}
            </MenuGroup>
          ))}
        </MenuPopup>
      </Menu>
    </>
  );
}
