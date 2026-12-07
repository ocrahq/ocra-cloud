import type { Context } from "hono";
import { apiError } from "../http.js";
import { platformAccess } from "../platforms/links.js";
import type { CodePlatform } from "../platforms/platform.js";
import { platformsOf } from "../platforms/registry.js";
import type { AppEnv } from "../types.js";

/** The platform and the user's token on it, or the refusal to answer. */
export async function reach(c: Context<AppEnv>, which: (p: CodePlatform) => boolean) {
  const platform = platformsOf(c.env, c.req.url).find(which);
  if (!platform) return { refusal: apiError(c, "not_found") } as const;
  const { token, linked } = await platformAccess(c.var.data, c.env, platform);
  if (!token)
    return { refusal: apiError(c, linked ? "upstream_unreachable" : "github_user") } as const;
  return { platform, token } as const;
}

export const byKind = (ref: { platform: CodePlatform["kind"] }) => (p: CodePlatform) =>
  p.kind === ref.platform;
