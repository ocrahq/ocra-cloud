import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuLinkItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { ApiError, api, type Me, why } from "./api.js";
import { clearCache } from "./cache.js";
import { OcraLogo } from "./eyes.js";
import { useInstance } from "./instance.js";
import { Link } from "./router.js";
import { rememberSignedIn } from "./signed-in.js";
import { brandTag, DOCS, GITHUB } from "./site.js";
import { chooseTheme, THEMES, type ThemeChoice, useThemeChoice } from "./theme.js";
import { useToast } from "./toast.js";

// The bar across the top of the signed-out pages, the account menu, the footer.

export function TopBar(props: { me: Me | null }) {
  const instance = useInstance();
  // A self-hosted server shows its own name, if it has one, not the hosted service's tag.
  const own = instance?.instanceName;
  const tag = instance === undefined ? null : instance ? own : brandTag(location.hostname);
  return (
    <header className="topbar">
      <Link to="/" className="brand">
        <OcraLogo size={24} className="brand-eyes" />
        ocra
        {tag && <span className={own ? "brand-tag own" : "brand-tag"}>{tag}</span>}
      </Link>
      <span className="spacer" />
      <a className="toplink hide-sm" href={DOCS} target="_blank" rel="noreferrer">
        Docs
      </a>
      <a className="toplink hide-sm" href={GITHUB} target="_blank" rel="noreferrer">
        GitHub
      </a>
      {props.me && <AccountMenu me={props.me} />}
    </header>
  );
}

function Avatar(props: { me: Me }) {
  return props.me.avatarUrl === null ? (
    <span className="avatar" aria-hidden="true">
      {props.me.login.slice(0, 1).toUpperCase()}
    </span>
  ) : (
    <img className="avatar" src={props.me.avatarUrl} alt="" />
  );
}

export function useSignOut() {
  const toast = useToast();
  return async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        toast(`Could not sign out: ${why(error)}.`, "error");
        return;
      }
    }
    rememberSignedIn(false);
    await clearCache();
    location.href = "/";
  };
}

/** A rail menu closed with the pointer leaves focus alone: focus back on its button would hold the rail open over the page. */
const focusBackForKeys = (closedWith: string) => closedWith === "keyboard";

/**
 * The account button and the few links it shows; compact: the avatar alone, as in the rail.
 * side: where the links open, beside the rail or below a bar.
 */
export function AccountMenu(props: { me: Me; compact?: boolean; side?: "bottom" | "right" }) {
  const { me } = props;
  const theme = useThemeChoice();
  const signOut = useSignOut();
  return (
    <Menu>
      <MenuTrigger
        className={props.compact ? "avatar-btn compact" : "avatar-btn"}
        aria-label={`Account: ${me.login}`}
      >
        <Avatar me={me} />
        <span className={props.compact ? "rail-label" : "small"}>{me.login}</span>
      </MenuTrigger>
      <MenuPopup
        className="account-menu"
        side={props.side ?? "bottom"}
        align="end"
        sideOffset={8}
        {...(props.compact && { finalFocus: focusBackForKeys })}
      >
        <div className="menu-head">
          <div className="strong">{me.login}</div>
          <div className="subtle small">
            {me.githubId === null ? "Signed in with single sign-on" : "Signed in with GitHub"}
          </div>
        </div>
        <MenuLinkItem render={<Link to="/settings" />}>Settings</MenuLinkItem>
        <MenuLinkItem href={DOCS} target="_blank" rel="noreferrer">
          Documentation
        </MenuLinkItem>
        <MenuLinkItem href="/privacy">Data policy</MenuLinkItem>
        <MenuSeparator />
        <MenuGroup>
          <MenuGroupLabel>Theme</MenuGroupLabel>
          <MenuRadioGroup value={theme} onValueChange={(v) => chooseTheme(v as ThemeChoice)}>
            {THEMES.map((t) => (
              <MenuRadioItem key={t.value} value={t.value}>
                {t.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator />
        <MenuItem onClick={signOut}>Sign out</MenuItem>
      </MenuPopup>
    </Menu>
  );
}

export function Footer() {
  const instance = useInstance();
  return (
    <footer className="footer">
      {instance === null && <a href="/privacy">Data policy</a>}
      <a href={DOCS} target="_blank" rel="noreferrer">
        Docs
      </a>
      <a href={GITHUB} target="_blank" rel="noreferrer">
        GitHub
      </a>
    </footer>
  );
}
