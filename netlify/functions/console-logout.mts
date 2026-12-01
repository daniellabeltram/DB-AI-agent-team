// POST /api/console/logout → 204, deletes the server-side session record and clears both cookies.
// Needs a valid session (401 otherwise), same-origin headers and X-CSRF-Token (403 otherwise).
import type { Config, Context } from "@netlify/functions";
import { clearedSessionCookies, destroySession, withCookies } from "./_lib/auth.ts";
import { defaultDeps, type ConsoleDeps } from "./_lib/blobs.ts";
import { guardConsoleRequest } from "./_lib/csrf.ts";
import { empty, logEvent, methodNotAllowed, toErrorResponse } from "./_lib/errors.ts";

export async function handleLogout(req: Request, deps: ConsoleDeps): Promise<Response> {
  try {
    if (req.method !== "POST") return methodNotAllowed(["POST"]);
    const auth = await guardConsoleRequest(req, deps, { stateChanging: true });
    if (!auth.ok) return auth.response;
    await destroySession(auth.session, deps);
    logEvent("logout");
    const res = empty(204);
    withCookies(res.headers, clearedSessionCookies());
    return res;
  } catch (err) {
    return toErrorResponse(err, "console-logout");
  }
}

export default async (req: Request, _context: Context) => handleLogout(req, defaultDeps());

export const config: Config = {
  path: "/api/console/logout",
  method: ["POST"],
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
