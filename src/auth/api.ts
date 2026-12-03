// Client-account calls for the auth pages (D-009 amendment A2, contract P1 item 4). Owner: supabase-auth-engineer (Jana).
//
// DENY-LISTED (src/auth/**): human-reviewed commits only. Lazy-loaded with the auth pages, never by the main bundle.
//
// Every function returns { ok: true, ... } or { ok: false, code } with a code from AuthErrorCode, never a Supabase message.
// No account enumeration: signUp, resendConfirmation and requestPasswordReset answer "check your email" for every address. They return a
// failure only for errors the Auth server gives BEFORE it looks the address up (verified in the Auth server source,
// supabase/auth master, read 2026-12-02: internal/api/signup.go, recover.go and resend.go), plus a network failure:
//   - signup_disabled, a malformed email, a rejected password, and the per-IP request limit are the same for every address;
//   - user_already_exists, over_email_send_rate_limit, email_address_not_authorized and a 500 can depend on whether the
//     account exists (they come after the lookup, or from sending the email), so they read as success.
// signIn may say email_not_confirmed: the Auth server checks the password first (internal/api/token.go,
// ResourceOwnerPasswordGrant), so that answer goes only to someone who already knows the password (Wren's AL-3b).
//
// Nothing here logs. Emails, passwords, tokens and token hashes never go to a console, a log, storage or a URL we build.
//
// The profile name (getProfile, updateDisplayName; supabase/migrations/0003_profile_display_name.sql): one column,
// public.profiles.display_name, read and written with the user's own token through supabase-js's REST client (the
// publishable key plus the memory session's access token; RLS limits both to the caller's own row). It is typed by the
// user, never copied from Google or user_metadata, shown as text only, and never authorizes anything.

import type { SupabaseClient } from "@supabase/supabase-js";
import { setSignedInName } from "../components/greeting";
import { EMAIL_CONFIRM_URL, PASSWORD_RESET_URL } from "../content/supabase-config";
import { getAuthClient } from "./client";

/** Minimum password length (P1 item 5; the dashboard setting must match). Counted in characters. */
export const MIN_PASSWORD_LENGTH = 12;

export type AuthErrorCode =
  | "invalid_email" // the address is not shaped like an email (checked before any call, and the server's format check)
  | "password_too_short" // fewer than MIN_PASSWORD_LENGTH characters (checked before any call)
  | "password_rejected" // the Auth server refused the password (too weak, or the same as the old one)
  | "bad_credentials" // sign-in failed: wrong password, no such account, or a Google-only account (one answer for all)
  | "email_not_confirmed" // the password was right but the email is not confirmed yet (AL-3b)
  | "signups_closed" // the dashboard has "Allow new users to sign up" off (same for every address)
  | "link_invalid" // the email link is expired, used or malformed
  | "no_session" // no signed-in session in this tab (for example, the reset link was not verified first)
  | "rate_limited" // too many attempts from this network; try again later
  | "invalid_name" // the profile name breaks the rules in checkDisplayName (checked before any call, and by the database)
  | "unavailable"; // Supabase could not be reached, or answered with a gateway error

export type AuthResult<T extends object, C extends AuthErrorCode> = ({ ok: true } & T) | { ok: false; code: C };

/** What the pages may show. From the memory session: for the UI only, never proof of anything. */
export type AccountUser = { id: string; email: string };

export type EmailLinkType = "email" | "recovery";

export type SignUpCode = "invalid_email" | "password_too_short" | "password_rejected" | "signups_closed" | "rate_limited" | "unavailable";
export type SignInCode = "bad_credentials" | "email_not_confirmed" | "rate_limited" | "unavailable";
export type ResetRequestCode = "invalid_email" | "rate_limited" | "unavailable";
export type ResendCode = "invalid_email" | "rate_limited" | "unavailable";
export type VerifyLinkCode = "link_invalid" | "rate_limited" | "unavailable";
export type NewPasswordCode = "password_too_short" | "password_rejected" | "no_session" | "rate_limited" | "unavailable";
export type ProfileCode = "no_session" | "rate_limited" | "unavailable";
export type SaveNameCode = "invalid_name" | "no_session" | "rate_limited" | "unavailable";

/** Most characters a profile name may have (counted in Unicode code points, like Postgres char_length). */
export const DISPLAY_NAME_MAX_LENGTH = 50;

/**
 * The same rules as the database check in 0003: C0 and C1 control characters (\p{Cc}), lone surrogates (\p{Cs}), the line
 * and paragraph separators, and the bidi embedding, override and isolate controls. Marks such as RLM, ZWJ (emoji) and ZWNJ
 * (Persian names) are allowed.
 */
const NAME_FORBIDDEN = /[\p{Cc}\p{Cs}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

export type DisplayNameCheck = { ok: true; value: string | null } | { ok: false; reason: "too_long" | "bad_character" };

/**
 * NFC, then trim (JavaScript trims every Unicode space, which is stricter than the database's btrim). Empty means "no
 * name" (null). Anything this accepts, the database check accepts too.
 */
export function checkDisplayName(raw: string): DisplayNameCheck {
  const value = raw.normalize("NFC").trim();
  if (value === "") return { ok: true, value: null };
  if (NAME_FORBIDDEN.test(value)) return { ok: false, reason: "bad_character" };
  if ([...value].length > DISPLAY_NAME_MAX_LENGTH) return { ok: false, reason: "too_long" };
  return { ok: true, value };
}

export interface AuthApi {
  /** Always { ok: true, next: "check_email" } unless the input or the network is the problem. */
  signUp(email: string, password: string): Promise<AuthResult<{ next: "check_email" }, SignUpCode>>;
  signIn(email: string, password: string): Promise<AuthResult<{ user: AccountUser }, SignInCode>>;
  /** Signs out this tab (scope "local"). The memory session is cleared before any network call. */
  signOut(): Promise<AuthResult<Record<never, never>, "unavailable">>;
  /**
   * Sends the sign-up confirmation email again (AS-5, AL-3). Always { ok: true, next: "check_email" } unless input or
   * network fail: an unknown address and an already-confirmed one both get 200 {} from the server (resend.go).
   */
  resendConfirmation(email: string): Promise<AuthResult<{ next: "check_email" }, ResendCode>>;
  /** Always { ok: true, next: "check_email" } ("if an account exists, we sent a link") unless input or network fail. */
  requestPasswordReset(email: string): Promise<AuthResult<{ next: "check_email" }, ResetRequestCode>>;
  /** Call ONLY from a tap on "Confirm my email" or "Save new password", never on page load (AC-10). */
  verifyEmailLink(tokenHash: string, type: EmailLinkType): Promise<AuthResult<{ user: AccountUser }, VerifyLinkCode>>;
  /** Needs the recovery session from verifyEmailLink(tokenHash, "recovery") in this tab. */
  setNewPassword(password: string): Promise<AuthResult<{ user: AccountUser }, NewPasswordCode>>;
  /** The memory session's user, or null. UI only: it is not verified and must never authorize anything. */
  currentUser(): Promise<AccountUser | null>;
  /** The caller's own profile name, or null when none is set (or there is no row). UI only, shown as text. */
  getProfile(): Promise<AuthResult<{ displayName: string | null }, ProfileCode>>;
  /** Set (or, for an empty value, clear) the caller's own profile name. Checks checkDisplayName before any call. */
  updateDisplayName(raw: string): Promise<AuthResult<{ displayName: string | null }, SaveNameCode>>;
}

/** The part of the Supabase client this module uses. Tests inject a mock with these methods. */
export type AuthClientLike = {
  auth: Pick<
    SupabaseClient["auth"],
    | "signUp"
    | "signInWithPassword"
    | "signOut"
    | "resend"
    | "resetPasswordForEmail"
    | "verifyOtp"
    | "updateUser"
    | "getSession"
  >;
  /** supabase-js's REST client: used only for public.profiles (display_name), with the memory session's token. */
  from: SupabaseClient["from"];
};

const EMAIL_SHAPE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
/** Supabase token hashes are hex, sometimes with a "pkce_" prefix. Anything else is refused without a call. */
const TOKEN_HASH_SHAPE = /^[A-Za-z0-9_-]{8,512}$/;
/** Gateway answers that auth-js turns into AuthRetryableFetchError (src/lib/fetch.ts l.75-97), plus 0 = no response. */
const UNREACHABLE_STATUSES = new Set([0, 502, 503, 504]);

type ErrorFacts = { status: number | undefined; code: string | undefined; name: string };

function facts(error: unknown): ErrorFacts {
  if (typeof error !== "object" || error === null) return { status: undefined, code: undefined, name: "" };
  const e = error as { status?: unknown; code?: unknown; name?: unknown };
  return {
    status: typeof e.status === "number" ? e.status : undefined,
    code: typeof e.code === "string" ? e.code : undefined,
    name: typeof e.name === "string" ? e.name : "",
  };
}

/** No answer from Supabase at all: a fetch failure, a gateway error, or a thrown non-Supabase error. */
function isUnreachable(f: ErrorFacts): boolean {
  if (f.name === "AuthRetryableFetchError") return true;
  if (f.status !== undefined && UNREACHABLE_STATUSES.has(f.status)) return true;
  return f.status === undefined && f.code === undefined && !f.name.startsWith("Auth");
}

/** The per-IP request limit (token bucket), applied before the Auth server looks at the address. */
const isIpRateLimit = (f: ErrorFacts): boolean => f.code === "over_request_rate_limit";

const normalizeEmail = (email: string): string => email.trim();
const isEmailShaped = (email: string): boolean => email.length <= 254 && EMAIL_SHAPE.test(email);
/** Characters, not UTF-16 units. The server counts bytes, which is never fewer, so it never refuses what this accepts. */
const isLongEnough = (password: string): boolean => [...password].length >= MIN_PASSWORD_LENGTH;

function toAccountUser(user: { id?: string; email?: string | undefined } | null | undefined): AccountUser | null {
  if (!user || typeof user.id !== "string" || user.id === "") return null;
  return { id: user.id, email: user.email ?? "" };
}

const CHECK_EMAIL = Object.freeze({ ok: true as const, next: "check_email" as const });

/** A profile read or write gives up after this long, so /account never hangs on "Loading". */
export const PROFILE_TIMEOUT_MS = 5_000;
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A PostgREST failure as one of our codes. status 0 is postgrest-js's "no response" (network, abort, timeout). An expired
 * or invalid token is 401 / PGRST30x. Before 0003 is applied the column is missing (42703 / PGRST204): that reads as
 * "unavailable", so the pages degrade to "Hello" without a name.
 */
function restFailure(status: number, error: unknown, forName: boolean): SaveNameCode {
  const code = typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : "";
  if (status === 0 || status >= 500) return "unavailable";
  if (status === 429) return "rate_limited";
  if (status === 401 || code.startsWith("PGRST30")) return "no_session";
  if (forName && (code === "23514" || code === "22001")) return "invalid_name";
  return "unavailable";
}

/** Exactly zero or one row of { display_name }; anything else is null (not an answer we expect). */
function oneName(data: unknown): { ok: true; rows: number; name: string | null } | { ok: false } {
  if (!Array.isArray(data) || data.length > 1) return { ok: false };
  if (data.length === 0) return { ok: true, rows: 0, name: null };
  const raw: unknown = (data[0] as { display_name?: unknown } | null)?.display_name;
  if (raw === null || raw === undefined) return { ok: true, rows: 1, name: null };
  if (typeof raw !== "string") return { ok: false };
  // The database holds only checked names; a value that fails our own check is not shown.
  const checked = checkDisplayName(raw);
  return { ok: true, rows: 1, name: checked.ok && checked.value === raw ? raw : null };
}

export function createAuthApi(client: AuthClientLike): AuthApi {
  const auth = client.auth;

  /** The memory session's user id, if it is shaped like one. Only a filter: RLS decides the row from the token. */
  async function sessionUserId(): Promise<string | null> {
    try {
      const { data, error } = await auth.getSession();
      const id = !error && data.session ? data.session.user?.id : undefined;
      return typeof id === "string" && UUID_SHAPE.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  const api: AuthApi = {
    async signUp(rawEmail, password) {
      const email = normalizeEmail(rawEmail);
      if (!isEmailShaped(email)) return { ok: false, code: "invalid_email" };
      if (!isLongEnough(password)) return { ok: false, code: "password_too_short" };
      let error: unknown;
      try {
        // No `data` option: we never send user metadata (the sign-up trigger ignores it anyway, R-12).
        ({ error } = await auth.signUp({ email, password, options: { emailRedirectTo: EMAIL_CONFIRM_URL } }));
      } catch (thrown) {
        error = thrown;
      }
      if (!error) return { ...CHECK_EMAIL };
      const f = facts(error);
      if (isUnreachable(f)) return { ok: false, code: "unavailable" };
      if (isIpRateLimit(f)) return { ok: false, code: "rate_limited" };
      if (f.code === "signup_disabled") return { ok: false, code: "signups_closed" };
      if (f.code === "weak_password" || f.name === "AuthWeakPasswordError") return { ok: false, code: "password_rejected" };
      if (f.code === "email_address_invalid" || f.code === "validation_failed") return { ok: false, code: "invalid_email" };
      // user_already_exists, email_exists, over_email_send_rate_limit, email_address_not_authorized, 500, anything else.
      return { ...CHECK_EMAIL };
    },

    async signIn(rawEmail, password) {
      const email = normalizeEmail(rawEmail);
      if (email === "" || password === "") return { ok: false, code: "bad_credentials" };
      try {
        const { data, error } = await auth.signInWithPassword({ email, password });
        if (!error) {
          const user = toAccountUser(data.user);
          return user && data.session ? { ok: true, user } : { ok: false, code: "bad_credentials" };
        }
        const f = facts(error);
        if (isUnreachable(f)) return { ok: false, code: "unavailable" };
        if (f.status === 429 || isIpRateLimit(f)) return { ok: false, code: "rate_limited" };
        if (f.code === "email_not_confirmed") return { ok: false, code: "email_not_confirmed" };
        return { ok: false, code: "bad_credentials" };
      } catch (thrown) {
        return { ok: false, code: isUnreachable(facts(thrown)) ? "unavailable" : "bad_credentials" };
      }
    },

    async signOut() {
      try {
        // "local": auth-js removes the memory session BEFORE it asks the server to revoke the refresh token, so this tab
        // is signed out even offline (GoTrueClient.ts l.4132-4142). An error after that only means "not revoked".
        await auth.signOut({ scope: "local" });
      } catch {
        // Checked below.
      }
      try {
        const { data } = await auth.getSession();
        if (!data.session) setSignedInName(null);
        return data.session ? { ok: false, code: "unavailable" } : { ok: true };
      } catch {
        return { ok: false, code: "unavailable" };
      }
    },

    async resendConfirmation(rawEmail) {
      const email = normalizeEmail(rawEmail);
      if (!isEmailShaped(email)) return { ok: false, code: "invalid_email" };
      let error: unknown;
      try {
        ({ error } = await auth.resend({ type: "signup", email, options: { emailRedirectTo: EMAIL_CONFIRM_URL } }));
      } catch (thrown) {
        error = thrown;
      }
      if (!error) return { ...CHECK_EMAIL };
      const f = facts(error);
      if (isUnreachable(f)) return { ok: false, code: "unavailable" };
      if (isIpRateLimit(f)) return { ok: false, code: "rate_limited" };
      if (f.code === "email_address_invalid" || f.code === "validation_failed") return { ok: false, code: "invalid_email" };
      // Unknown address, already confirmed (both 200 {}), sending failed, the per-user cool-down: all read the same.
      return { ...CHECK_EMAIL };
    },

    async requestPasswordReset(rawEmail) {
      const email = normalizeEmail(rawEmail);
      if (!isEmailShaped(email)) return { ok: false, code: "invalid_email" };
      let error: unknown;
      try {
        ({ error } = await auth.resetPasswordForEmail(email, { redirectTo: PASSWORD_RESET_URL }));
      } catch (thrown) {
        error = thrown;
      }
      if (!error) return { ...CHECK_EMAIL };
      const f = facts(error);
      if (isUnreachable(f)) return { ok: false, code: "unavailable" };
      if (isIpRateLimit(f)) return { ok: false, code: "rate_limited" };
      if (f.code === "email_address_invalid" || f.code === "validation_failed") return { ok: false, code: "invalid_email" };
      // No account (a plain 200 from the server), sending failed, the per-user cool-down: all read the same.
      return { ...CHECK_EMAIL };
    },

    async verifyEmailLink(tokenHash, type) {
      if (typeof tokenHash !== "string" || !TOKEN_HASH_SHAPE.test(tokenHash)) return { ok: false, code: "link_invalid" };
      if (type !== "email" && type !== "recovery") return { ok: false, code: "link_invalid" };
      try {
        // Exactly the token hash and type from the link; no redirect, no email, nothing else.
        const { data, error } = await auth.verifyOtp({ token_hash: tokenHash, type });
        if (!error) {
          const user = toAccountUser(data.user);
          return user && data.session ? { ok: true, user } : { ok: false, code: "link_invalid" };
        }
        const f = facts(error);
        if (isUnreachable(f)) return { ok: false, code: "unavailable" };
        if (f.status === 429 || isIpRateLimit(f)) return { ok: false, code: "rate_limited" };
        return { ok: false, code: "link_invalid" };
      } catch (thrown) {
        return { ok: false, code: isUnreachable(facts(thrown)) ? "unavailable" : "link_invalid" };
      }
    },

    async setNewPassword(password) {
      if (!isLongEnough(password)) return { ok: false, code: "password_too_short" };
      try {
        const { data, error } = await auth.updateUser({ password });
        if (!error) {
          const user = toAccountUser(data.user);
          return user ? { ok: true, user } : { ok: false, code: "no_session" };
        }
        const f = facts(error);
        if (isUnreachable(f)) return { ok: false, code: "unavailable" };
        if (f.status === 429 || isIpRateLimit(f)) return { ok: false, code: "rate_limited" };
        if (f.name === "AuthSessionMissingError" || f.status === 401 || f.code === "session_not_found" || f.code === "user_not_found") {
          return { ok: false, code: "no_session" };
        }
        return { ok: false, code: "password_rejected" };
      } catch (thrown) {
        return { ok: false, code: isUnreachable(facts(thrown)) ? "unavailable" : "no_session" };
      }
    },

    async currentUser() {
      try {
        const { data, error } = await auth.getSession();
        if (error || !data.session) return null;
        return toAccountUser(data.session.user);
      } catch {
        return null;
      }
    },

    async getProfile() {
      const id = await sessionUserId();
      if (!id) return { ok: false, code: "no_session" };
      try {
        // GET /rest/v1/profiles?select=display_name&id=eq.<id>. No retries (a paused project should fail fast), 5 s cap.
        const { data, error, status } = await client
          .from("profiles")
          .select("display_name")
          .eq("id", id)
          .retry(false)
          .abortSignal(AbortSignal.timeout(PROFILE_TIMEOUT_MS));
        if (error) return { ok: false, code: restFailure(status, error, false) as ProfileCode };
        const got = oneName(data);
        if (!got.ok) return { ok: false, code: "unavailable" };
        setSignedInName(got.name);
        return { ok: true, displayName: got.name };
      } catch {
        return { ok: false, code: "unavailable" };
      }
    },

    async updateDisplayName(raw) {
      if (typeof raw !== "string") return { ok: false, code: "invalid_name" };
      const checked = checkDisplayName(raw);
      if (!checked.ok) return { ok: false, code: "invalid_name" };
      const id = await sessionUserId();
      if (!id) return { ok: false, code: "no_session" };
      try {
        // PATCH /rest/v1/profiles?id=eq.<id>&select=display_name with exactly { display_name } (the only column the
        // authenticated role may update). Never sends role, id or anything else.
        const { data, error, status } = await client
          .from("profiles")
          .update({ display_name: checked.value })
          .eq("id", id)
          .select("display_name")
          .abortSignal(AbortSignal.timeout(PROFILE_TIMEOUT_MS));
        if (error) return { ok: false, code: restFailure(status, error, true) };
        const got = oneName(data);
        // Zero rows: the token's user is not this id, or there is no profile row. Nothing was saved.
        if (!got.ok || got.rows !== 1) return { ok: false, code: "unavailable" };
        setSignedInName(got.name);
        return { ok: true, displayName: got.name };
      } catch {
        return { ok: false, code: "unavailable" };
      }
    },
  };
  return api;
}

let shared: AuthApi | null = null;

/** The API on the shared memory client (client.ts). Pages call this; tests use createAuthApi with a mock. */
export function getAuthApi(): AuthApi {
  if (!shared) {
    const client = getAuthClient();
    // A session can end without a tap on Sign out (a failed refresh, a sign-out elsewhere): clear the header greeting then too.
    client.auth.onAuthStateChange((_event, session) => {
      if (!session) setSignedInName(null);
    });
    shared = createAuthApi(client);
  }
  return shared;
}
