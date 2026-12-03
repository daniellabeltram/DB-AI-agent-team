// Continue with Google: our own PKCE leg (D-009 amendment A2, phase 1; R-23 adapted to the main site). Owner: supabase-auth-engineer (Jana).
//
// DENY-LISTED (src/auth/**): human-reviewed commits only. Loaded only inside the lazy auth chunk, never by the main bundle.
//
// Why not supabase.auth.signInWithOAuth: our client is memory only (persistSession: false). auth-js then ignores any
// custom storage, so the stock PKCE verifier lives in the page's memory and is lost on the full-page redirect to Google,
// and exchangeCodeForSession cannot take a verifier we hold ourselves (auth-js 2.119.0, GoTrueClient.ts l.2018-2084 reads it
// only from the client's storage). So this file runs the leg itself:
//   1. start(): a fresh 32-byte S256 verifier (WebCrypto), kept with { createdAt, next } in THIS tab's sessionStorage under
//      "pb-pkce-public", then a full-page navigation to <SUPABASE_URL>/auth/v1/authorize?provider=google&redirect_to=
//      <origin>/auth/callback&code_challenge=..&code_challenge_method=s256. Nothing else: no prompt, access_type or login_hint
//      (Supabase passes non-reserved parameters through to Google; prompt=none would be a silent sign-in).
//   2. finish(): reads the stored record and DELETES it before anything else, refuses fragment tokens, handles
//      error/error_code returns, refuses a missing or > 5 min old verifier, then POSTs { auth_code, code_verifier } to
//      <SUPABASE_URL>/auth/v1/token?grant_type=pkce (the same request auth-js 2.119.0 makes, l.2058-2069; the Auth server's
//      token.go) and hands the two tokens to setSession on the memory client (which checks them with GET /auth/v1/user,
//      keeps them in memory and broadcasts nothing, l.3614-3670).
// The endpoint and body come from library and server source, not the public docs: re-test this leg on every supabase-js bump.
//
// sessionStorage is used ONLY here, ONLY for { verifier, createdAt, next }, for at most 5 minutes, and is emptied on every
// callback (success or failure) and whenever /login or /signup opens. Tokens are never stored: they go straight to the
// memory client. Nothing here logs. error_description from the URL is never shown (anyone can put text there).
// The session is for the UI only; nothing on our servers trusts it in phase 1 (the Agent Console keeps the v1 password).

import { AUTH_REDIRECT_ORIGIN, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../content/supabase-config";
import { getAuthClient } from "./client";
import { safeNext } from "./redirects";

/** The one sessionStorage key (per tab). The console's future key is "pb-pkce-console" (R-23); it is not used in phase 1. */
export const PKCE_STORAGE_KEY = "pb-pkce-public";
/** The verifier is refused after this long. Supabase's own auth code also lives 5 minutes. */
export const PKCE_MAX_AGE_MS = 5 * 60_000;
/** A stored createdAt this far in the future (clock change) still counts as valid; anything later is refused. */
const FUTURE_SKEW_MS = 60_000;
export const OAUTH_CALLBACK_PATH = "/auth/callback";
/**
 * The exact redirect_to. It must be in the Supabase dashboard's Redirect URLs list, exactly. Built at run time from the
 * deny-listed origin so the bundle holds no new literal URL on the main host (the dist host guard allows only the origin
 * and the two email-link URLs as literals).
 */
export const OAUTH_CALLBACK_URL = new URL(OAUTH_CALLBACK_PATH, AUTH_REDIRECT_ORIGIN).href;
/** Where a successful sign-in goes when there is no (safe) next. */
export const DEFAULT_AFTER_SIGN_IN = "/account";
const EXCHANGE_TIMEOUT_MS = 15_000;

/** RFC 7636 verifier alphabet and length. Ours are always 43 characters (32 random bytes, base64url). */
const VERIFIER_SHAPE = /^[A-Za-z0-9\-._~]{43,128}$/;
/** Supabase auth codes are UUIDs today; accept any short unreserved string so a format change fails at the server, not here. */
const CODE_SHAPE = /^[A-Za-z0-9\-._~]{8,512}$/;
/** Keys that mean "tokens in the fragment" (the implicit flow). Never used, always refused. */
const FRAGMENT_TOKEN_KEYS = ["access_token", "refresh_token", "provider_token", "provider_refresh_token"];

export type StartCode = "unavailable";
export type FinishCode =
  | "cancelled" // the person cancelled on Google's screen (error=access_denied)
  | "expired" // no verifier in this tab, an unreadable one, or one older than 5 minutes
  | "signups_closed" // "Allow new users to sign up" is off and this Google account is new
  | "failed" // a missing or bad code, fragment tokens, any other error return, or the exchange was refused
  | "rate_limited"
  | "unavailable"; // Supabase could not be reached or answered with a 5xx

export type StartResult = { ok: true } | { ok: false; code: StartCode };
export type FinishResult = { ok: true; next: string } | { ok: false; code: FinishCode };

type MinimalStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface OAuthDeps {
  /** This tab's sessionStorage. A getter, because merely touching window.sessionStorage can throw (storage blocked). */
  storage(): MinimalStorage;
  crypto: Pick<Crypto, "getRandomValues" | "subtle">;
  fetch: typeof fetch;
  now(): number;
  /** Full-page navigation to Supabase's /authorize. */
  assign(url: string): void;
  /** setSession on the memory client: "held" only when a session is now held; "unavailable" when Supabase can't be reached. */
  setSession(tokens: { access_token: string; refresh_token: string }): Promise<"held" | "refused" | "unavailable">;
  supabaseUrl: string;
  publishableKey: string;
  callbackUrl: string;
  origin: string;
}

export interface GoogleSignIn {
  /** Store a fresh verifier and leave for Google. `next` must already be a safe same-origin path (or null). */
  start(opts: { next: string | null }): Promise<StartResult>;
  /** Run on /auth/callback with the query and fragment as they arrived. Always empties the stored record first. */
  finish(input: { query: URLSearchParams; fragment: string }): Promise<FinishResult>;
  /** Forget any pending sign-in in this tab (called when /login or /signup opens). Never throws. */
  abandon(): void;
}

const enc = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** S256 code challenge: base64url(SHA-256(ASCII verifier)), RFC 7636 section 4.2. Exported for the RFC test vector. */
export async function s256(verifier: string, subtle: SubtleCrypto): Promise<string> {
  const digest = await subtle.digest("SHA-256", enc.encode(verifier));
  return base64url(new Uint8Array(digest));
}

interface StoredFlow {
  verifier: string;
  createdAt: number;
  next: string | null;
}

function parseStored(raw: string | null): StoredFlow | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  if (typeof r["verifier"] !== "string" || !VERIFIER_SHAPE.test(r["verifier"])) return null;
  if (typeof r["createdAt"] !== "number" || !Number.isFinite(r["createdAt"])) return null;
  const next = r["next"];
  if (next !== null && typeof next !== "string") return null;
  return { verifier: r["verifier"], createdAt: r["createdAt"], next };
}

/** Read the fragment's keys without ever using the values. */
function fragmentParams(fragment: string): URLSearchParams {
  const body = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  try {
    return new URLSearchParams(body);
  } catch {
    return new URLSearchParams();
  }
}

/** Map an error return (query wins over fragment, as in auth-js parseParametersFromURL) to one of our codes. */
function errorCodeFrom(query: URLSearchParams, frag: URLSearchParams): FinishCode | null {
  const pick = (k: string): string | null => query.get(k) ?? frag.get(k);
  const error = pick("error");
  const errorCode = pick("error_code");
  const description = pick("error_description");
  if (error === null && errorCode === null && description === null) return null;
  if (errorCode === "signup_disabled") return "signups_closed";
  if (error === "access_denied") return "cancelled";
  return "failed";
}

export function createGoogleSignIn(deps: OAuthDeps): GoogleSignIn {
  const remove = (): void => {
    try {
      deps.storage().removeItem(PKCE_STORAGE_KEY);
    } catch {
      // Storage blocked: there is nothing stored to remove.
    }
  };

  /** Read the record and delete it in the same step, before the caller looks at anything else. */
  const take = (): string | null => {
    let raw: string | null = null;
    try {
      raw = deps.storage().getItem(PKCE_STORAGE_KEY);
    } catch {
      raw = null;
    }
    remove();
    return raw;
  };

  return {
    async start({ next }) {
      let verifier: string;
      let challenge: string;
      try {
        verifier = base64url(deps.crypto.getRandomValues(new Uint8Array(32)));
        challenge = await s256(verifier, deps.crypto.subtle);
      } catch {
        return { ok: false, code: "unavailable" }; // no WebCrypto (an insecure context): never fall back to "plain"
      }
      const safe = safeNext(next, deps.origin);
      const record: StoredFlow = { verifier, createdAt: deps.now(), next: safe };
      try {
        const storage = deps.storage();
        storage.setItem(PKCE_STORAGE_KEY, JSON.stringify(record));
        // Some browsers accept setItem and drop the value (storage full or blocked): check it really stuck.
        if (storage.getItem(PKCE_STORAGE_KEY) === null) throw new Error("storage");
      } catch {
        remove();
        return { ok: false, code: "unavailable" };
      }
      // Exactly these four parameters, in this order. Never prompt, access_type, login_hint, scopes or anything else.
      const params = new URLSearchParams({
        provider: "google",
        redirect_to: deps.callbackUrl,
        code_challenge: challenge,
        code_challenge_method: "s256",
      });
      deps.assign(`${deps.supabaseUrl}/auth/v1/authorize?${params.toString()}`);
      return { ok: true };
    },

    async finish({ query, fragment }) {
      // 1. Read and delete the verifier before anything else, so it can never be used twice or linger after a failure.
      const raw = take();
      const frag = fragmentParams(fragment);

      // 2. Tokens in the fragment (the implicit flow) are never used. Fail closed, even if a code is also present.
      if (FRAGMENT_TOKEN_KEYS.some((k) => frag.has(k))) return { ok: false, code: "failed" };

      // 3. Cancelled or errored returns. error_description is attacker-controllable text: never shown, never logged.
      const err = errorCodeFrom(query, frag);
      if (err) return { ok: false, code: err };

      // 4. The code, then the verifier (missing, unreadable or older than 5 minutes is refused).
      const code = query.get("code");
      if (code === null || !CODE_SHAPE.test(code) || query.getAll("code").length !== 1) return { ok: false, code: "failed" };
      const stored = parseStored(raw);
      if (!stored) return { ok: false, code: "expired" };
      const age = deps.now() - stored.createdAt;
      if (age > PKCE_MAX_AGE_MS || age < -FUTURE_SKEW_MS) return { ok: false, code: "expired" };

      // 5. The exchange: POST /auth/v1/token?grant_type=pkce with { auth_code, code_verifier }.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), EXCHANGE_TIMEOUT_MS);
      let res: Response;
      try {
        res = await deps.fetch(`${deps.supabaseUrl}/auth/v1/token?grant_type=pkce`, {
          method: "POST",
          // The same headers auth-js sends for the publishable key (supabase-js SupabaseClient.ts l.681-684, auth-js fetch.ts l.186).
          headers: {
            "Content-Type": "application/json;charset=UTF-8",
            apikey: deps.publishableKey,
            Authorization: `Bearer ${deps.publishableKey}`,
            "X-Supabase-Api-Version": "2024-01-01",
          },
          body: JSON.stringify({ auth_code: code, code_verifier: stored.verifier }),
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: controller.signal,
        });
      } catch {
        return { ok: false, code: "unavailable" };
      } finally {
        clearTimeout(timer);
      }
      if (res.status === 429) return { ok: false, code: "rate_limited" };
      if (res.status >= 500) return { ok: false, code: "unavailable" };
      if (!res.ok) return { ok: false, code: "failed" }; // expired, used or foreign code, wrong verifier: one answer

      let body: unknown;
      try {
        body = await res.json();
      } catch {
        return { ok: false, code: "failed" };
      }
      const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
      const access = b["access_token"];
      const refresh = b["refresh_token"];
      if (typeof access !== "string" || access === "" || typeof refresh !== "string" || refresh === "") return { ok: false, code: "failed" };

      // 6. Into the memory client only. setSession checks the access token with GET /auth/v1/user before keeping it.
      let held: "held" | "refused" | "unavailable";
      try {
        held = await deps.setSession({ access_token: access, refresh_token: refresh });
      } catch {
        held = "unavailable";
      }
      if (held === "unavailable") return { ok: false, code: "unavailable" };
      if (held !== "held") return { ok: false, code: "failed" };

      // 7. Same-origin relative next only, checked again (the stored value is only as trustworthy as this tab).
      return { ok: true, next: safeNext(stored.next, deps.origin) ?? DEFAULT_AFTER_SIGN_IN };
    },

    abandon() {
      remove();
    },
  };
}

/** The real browser wiring: this tab's sessionStorage, WebCrypto, fetch and the shared memory client. */
export function browserOAuthDeps(): OAuthDeps {
  return {
    storage: () => window.sessionStorage,
    crypto: globalThis.crypto,
    fetch: (input, init) => globalThis.fetch(input, init),
    now: () => Date.now(),
    assign: (url) => location.assign(url),
    async setSession(tokens) {
      const { data, error } = await getAuthClient().auth.setSession(tokens);
      if (!error) return data.session !== null ? "held" : "refused";
      // auth-js reports a network failure or a gateway 502/503/504 as AuthRetryableFetchError (lib/fetch.ts l.75-97).
      const status = (error as { status?: unknown }).status;
      if (error.name === "AuthRetryableFetchError" || status === 0 || status === 502 || status === 503 || status === 504) return "unavailable";
      return "refused";
    },
    supabaseUrl: SUPABASE_URL,
    publishableKey: SUPABASE_PUBLISHABLE_KEY,
    callbackUrl: OAUTH_CALLBACK_URL,
    origin: location.origin,
  };
}

let shared: GoogleSignIn | null = null;

/** The leg on the real browser. Pages call this; tests use createGoogleSignIn with their own deps. */
export function getGoogleSignIn(): GoogleSignIn {
  shared ??= createGoogleSignIn(browserOAuthDeps());
  return shared;
}
