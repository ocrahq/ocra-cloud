import type { CodePlatformKind } from "../../src/shared/index.js";

// The code platforms by name, limited to those this deployment offers (`Me.platforms`).

export const PLATFORM_NAME: Record<CodePlatformKind, string> = {
  github: "GitHub",
  gitlab: "GitLab",
};

const NUMBER_MARK: Record<CodePlatformKind, string> = { github: "#", gitlab: "!" };

/** A pull request's number as its platform writes it: "#12" on GitHub, "!12" on GitLab. */
export const pullNumber = (platform: CodePlatformKind, number: number | string) =>
  `${NUMBER_MARK[platform] ?? "#"}${number}`;

/** What the platform calls a pull request, in sentence case. */
export const PULL_NOUN: Record<CodePlatformKind, string> = {
  github: "Pull request",
  gitlab: "Merge request",
};

const PUBLIC_HOST: Record<CodePlatformKind, string> = {
  github: "github.com",
  gitlab: "gitlab.com",
};

/** The platform, and its host only where that is not the public one its name already says. */
export const platformOn = (platform: CodePlatformKind, host: string) =>
  host === PUBLIC_HOST[platform] ? PLATFORM_NAME[platform] : `${PLATFORM_NAME[platform]} · ${host}`;

/** The platforms as a sentence names them: "GitHub", "GitHub or GitLab". */
export function platformsText(kinds: readonly CodePlatformKind[]): string {
  const names = [...new Set(kinds)].map((k) => PLATFORM_NAME[k]);
  return names.length > 0 ? names.join(" or ") : "a code platform";
}

/** A choice of platform; none where the deployment offers only one, which is then the value. */
export function PlatformSelect(props: {
  platforms: readonly CodePlatformKind[];
  value: CodePlatformKind;
  onChange: (p: CodePlatformKind) => void;
}) {
  if (props.platforms.length < 2) return null;
  return (
    <select
      className="input"
      aria-label="Platform"
      value={props.value}
      onChange={(e) => props.onChange(e.target.value as CodePlatformKind)}
    >
      {props.platforms.map((p) => (
        <option key={p} value={p}>
          {PLATFORM_NAME[p]}
        </option>
      ))}
    </select>
  );
}
