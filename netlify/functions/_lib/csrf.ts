// Same-origin and CSRF checks for every /api/console/* route (S-4; web-app-security skill).
//
// 1. Sec-Fetch-Site must be "same-origin" (all current browsers send it; a missing header is refused).
// 2. Origin must equal the origin of the `URL` env var (Netlify's main site URL). Required on state-changing
//    methods; on GET/HEAD browsers omit it for same-origin requests, so it's checked only when present.
// 3. State-changing requests also need X-CSRF-Token == HMAC(k_csrf, sid) (see auth.ts).
// The order is: same-origin → session (401) → CSRF token (403).
import { csrfTokenMatches, requireSession, type SessionResult } from "./auth.ts";
import type { ConsoleDeps } from "./blobs.ts";
import { jsonError, logEvent } from "./errors.ts";

export const CSRF_HEADER = "x-csrf-token";

const SAFE_METHODS = new Set(["GET", "HEAD"]);

export function expectedOrigin(deps: ConsoleDeps): string | null {
  const site = deps.env("URL");
  if (!site) return null;
  try {
    const u = new URL(site);
    return u.protocol === "https:" || u.hostname === "localhost" ? u.origin : null;
  } catch {
    return null;
  }
}

/** Returns a 403 (or 500 when `URL` is missing) Response, or null when the request is same-origin. */
export function checkSameOrigin(req: Request, deps: ConsoleDeps): Response | null {
  const want = expectedOrigin(deps);
  if (!want) {
    logEvent("config_error", { missing: "URL" });
    return jsonError(500, "server_error", "Something went wrong. Please try again.");
  }
  if (req.headers.get("sec-fetch-site") !== "same-origin") return jsonError(403, "forbidden", "Request not allowed.");
  const origin = req.headers.get("origin");
  if (origin === null && SAFE_METHODS.has(req.method)) return null;
  if (origin !== want) return jsonError(403, "forbidden", "Request not allowed.");
  return null;
}

export interface GuardOptions {
  /** true for POST/PUT/PATCH/DELETE routes (logout, jobs, cancel, approve, reject). Default: by method. */
  stateChanging?: boolean;
}

/** The one guard every authenticated console route runs first. */
export async function guardConsoleRequest(req: Request, deps: ConsoleDeps, options: GuardOptions = {}): Promise<SessionResult> {
  const originFail = checkSameOrigin(req, deps);
  if (originFail) return { ok: false, response: originFail };
  const auth = await requireSession(req, deps);
  if (!auth.ok) return auth;
  const stateChanging = options.stateChanging ?? !SAFE_METHODS.has(req.method);
  if (stateChanging && !csrfTokenMatches(req.headers.get(CSRF_HEADER), auth.session)) {
    return { ok: false, response: jsonError(403, "csrf_failed", "Your session check failed. Reload the page and try again.") };
  }
  return auth;
}
