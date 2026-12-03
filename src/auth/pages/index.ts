// Entry of the lazy auth chunk: mountAuthPage(path, root) (contract P1 item 5). Owner: frontend-engineer (Piper).
// DENY-LISTED (src/auth/**). Imported only with a dynamic import() from src/pages/auth.ts, so supabase-js never
// enters the main bundle's static closure. Every route here is a screen inside the shell the main router already built.
import { showExpired, mountConfirm, type LinkParams } from "./confirm";
import { mountAccount } from "./account";
import { mountProfile } from "./profile";
import { mountCallback } from "./callback";
import { mountLogin } from "./login";
import { mountReset } from "./reset";
import { mountSignup } from "./signup";
import { createScope, type AuthEnv } from "./shared";

export type { AuthEnv } from "./shared";

export interface AuthPageHandle {
  cleanup(): void;
  /** Resolves when the first screen is on the page (tests await it). */
  ready: Promise<void>;
}

const normalize = (path: string): string => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/** Read token_hash and type from the query, then remove the whole query from the address bar at once. */
function takeLinkParams(query: URLSearchParams): LinkParams {
  const params: LinkParams = { tokenHash: query.get("token_hash"), type: query.get("type") };
  if (location.search !== "") history.replaceState(history.state, "", location.pathname);
  return params;
}

export function mountAuthPage(path: string, root: HTMLElement, env?: Partial<AuthEnv>): AuthPageHandle {
  const route = normalize(path);
  // The Google callback needs to know whether a fragment arrived (implicit-flow tokens are refused, errors are shown).
  const arrivedFragment = location.hash;
  // Tokens or errors in a URL fragment are never used: strip them before anything else runs (F-7).
  if (/(?:^|[#&])(?:access_token|refresh_token|error|error_code|error_description)=/.test(location.hash)) {
    history.replaceState(history.state, "", location.pathname + location.search);
  }
  const full: AuthEnv = {
    navigate:
      env?.navigate ??
      ((to) => {
        // Only a single-slash, same-origin path is ever followed (N-1).
        if (/^\/(?![\/\\])/.test(to)) location.assign(to);
      }),
    query: env?.query ?? new URLSearchParams(location.search),
    origin: env?.origin ?? location.origin,
    initial: env?.initial ?? true,
  };
  const { scope, cleanup } = createScope(root, full);

  // Email-link pages: strip the query before anything else, so the token never sits in the address bar or history.
  const isLink = route.startsWith("/auth/");
  const link: LinkParams = isLink ? takeLinkParams(full.query) : { tokenHash: null, type: null };

  const run = async (): Promise<void> => {
    switch (route) {
      case "/login":
        return mountLogin(scope);
      case "/signup":
        return mountSignup(scope);
      case "/account":
        return mountAccount(scope);
      case "/account/profile":
        return mountProfile(scope);
      case "/auth/confirm":
        return mountConfirm(scope, link);
      case "/auth/reset-password":
        return mountReset(scope, link);
      case "/auth/callback":
        return mountCallback(scope, { query: full.query, fragment: arrivedFragment });
      default:
        return showExpired(scope);
    }
  };
  return { cleanup, ready: run() };
}
