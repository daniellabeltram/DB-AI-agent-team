// POST /api/console/login  { password } → 200 { csrfToken, expiresAt, idleTimeoutSeconds } + session cookies
// Every failure (wrong password, locked out, malformed hash) gets the same 401 "login_failed" body.
// Rate limit 5/60 s per IP (Netlify) + lockout in Blobs keyed by HMAC(ip): 10 failures → 15 min (S-5).
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import {
  clearLoginFailures, createSession, ipHmac, isLockedOut, MAX_PASSWORD_LENGTH, recordLoginFailure,
  SESSION_IDLE_MS, verifyPassword, withCookies,
} from "./_lib/auth.ts";
import { defaultDeps, type ConsoleDeps } from "./_lib/blobs.ts";
import { checkSameOrigin } from "./_lib/csrf.ts";
import { HttpError, json, jsonError, logEvent, methodNotAllowed, readJsonBody, toErrorResponse } from "./_lib/errors.ts";

const LoginBody = z.strictObject({ password: z.string().min(1).max(MAX_PASSWORD_LENGTH) });

const loginFailed = () => jsonError(401, "login_failed", "That password didn't work. Check it and try again.");

export async function handleLogin(req: Request, ip: string, deps: ConsoleDeps): Promise<Response> {
  try {
    if (req.method !== "POST") return methodNotAllowed(["POST"]);
    const originFail = checkSameOrigin(req, deps);
    if (originFail) return originFail;

    const parsed = LoginBody.safeParse(await readJsonBody(req, 4 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_request", "Enter your password.");

    const stored = deps.env("CONSOLE_PASSWORD_HASH");
    if (!stored) {
      logEvent("config_error", { missing: "CONSOLE_PASSWORD_HASH" });
      return jsonError(500, "server_error", "Something went wrong. Please try again.");
    }

    const ipKey = ipHmac(ip, deps);
    if (await isLockedOut(ipKey, deps)) {
      logEvent("login_locked");
      return loginFailed();
    }
    if (!(await verifyPassword(parsed.data.password, stored))) {
      const rec = await recordLoginFailure(ipKey, deps);
      logEvent("login_failed", { failures: rec.failures, locked: rec.lockedUntil > deps.now() });
      return loginFailed();
    }

    await clearLoginFailures(ipKey, deps);
    const { session, setCookies } = await createSession(deps);
    logEvent("login_ok");
    const res = json({
      csrfToken: session.csrfToken,
      expiresAt: new Date(session.expiresAt).toISOString(),
      idleTimeoutSeconds: SESSION_IDLE_MS / 1000,
    });
    withCookies(res.headers, setCookies);
    return res;
  } catch (err) {
    return toErrorResponse(err, "console-login");
  }
}

export default async (req: Request, context: Context) => handleLogin(req, context.ip, defaultDeps());

export const config: Config = {
  path: "/api/console/login",
  method: ["POST"],
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
