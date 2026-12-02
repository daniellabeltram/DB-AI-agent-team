// The one Supabase client for client accounts (D-009 amendment A2, contract P1 item 3). Owner: supabase-auth-engineer (Jana).
//
// DENY-LISTED (src/auth/**): human-reviewed commits only. Load it only from the auth pages, as a lazy chunk, so the main
// bundle and the service worker precache never contain supabase-js.
//
// Memory only. Verified in @supabase/auth-js 2.119.0 (node_modules/@supabase/auth-js/src/GoTrueClient.ts):
// - persistSession: false makes the session store a private in-memory object; a custom `storage` and `userStorage` are
//   ignored (l.517-535). Nothing is written to localStorage or sessionStorage, so a reload signs the client out (§6.1).
// - The BroadcastChannel is created only when persistSession is true (l.537), and the session is posted only through that
//   channel (l.5257-5258). With persistSession: false it is null, so nothing is broadcast to other tabs.
// - detectSessionInUrl: false means the client never reads tokens or codes from the URL on load (l.691). Our pages handle
//   their own URLs: email links carry a token_hash that is verified only on a tap (see api.ts).
// - flowType "pkce" (the default is "implicit", l.209), so signUp and resetPasswordForEmail send a code challenge and the
//   Auth server never puts tokens in a URL fragment for our flows.
// Two library side effects, neither a session: auth-js's lock module probes localStorage once on import by writing and
// removing a random "lswt-..." key (src/lib/locks.ts l.21-26, src/lib/helpers.ts l.62-66), and the realtime client keeps a
// reference to sessionStorage that it uses only for a socket's long-poll fallback (we never open a socket).
//
// The session here is for the UI only. Nothing on our servers trusts it in phase 1: the Agent Console keeps the v1 password.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../content/supabase-config";

/** The pinned options (P1 item 3). Exported so tests can prove them; never change one without security-expert. */
export const AUTH_CLIENT_OPTIONS = Object.freeze({
  auth: Object.freeze({
    persistSession: false,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    flowType: "pkce" as const,
  }),
});

let instance: SupabaseClient | null = null;

/** The memory-only client, created on first use and shared by every auth page in this tab. */
export function getAuthClient(): SupabaseClient {
  instance ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, AUTH_CLIENT_OPTIONS);
  return instance;
}
