import type { AppBindings } from "./bindings.js";

/** This deployment's OpenID Connect client, when it has one. */
export function oidcClientOf(env: AppBindings): OidcClient | undefined {
  if (!env.OIDC_ISSUER || !env.OIDC_CLIENT_ID || !env.OIDC_CLIENT_SECRET) return undefined;
  return {
    issuer: env.OIDC_ISSUER.replace(/\/+$/, ""),
    id: env.OIDC_CLIENT_ID,
    secret: env.OIDC_CLIENT_SECRET,
    name: env.OIDC_NAME || "SSO",
  };
}

// Signing in through an OpenID Connect provider: a company's SSO, or a
// self-hosted GitLab, which is one. Authorization code with PKCE; who signed
// in is read from the userinfo endpoint over TLS, so no ID token is parsed.

export type OidcClient = { issuer: string; id: string; secret: string; name: string };
