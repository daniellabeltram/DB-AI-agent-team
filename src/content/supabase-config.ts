// Supabase project settings for client accounts (D-009 amendment A2, contract P1 item 1). Owner: supabase-auth-engineer (Jana).
//
// DENY-LISTED: changes only through a human-reviewed commit, never through an Agent Console proposal. A changed URL would
// send clients' passwords to another project; a changed redirect origin would send their email links elsewhere.
// Constants only, no imports, so nothing outside the deny-list can change what this file holds.
//
// The publishable key (sb_publishable_...) is public by design: it identifies the project and can do only what RLS
// allows the anon and authenticated roles. NEVER put a secret key (sb_secret_...), a legacy service_role or anon JWT,
// or a JWT secret here or anywhere else in the app. Admin work (roles, deleting users) is done in the Supabase dashboard.
// There are no environment variables for Supabase: these two values live only in this file.

/** The project's API URL (Free plan, us-east-2). */
export const SUPABASE_URL = "https://kzlsrvoofsfgesfwfbky.supabase.co";

/** The project's publishable key. Public by design; never a secret or service_role key. */
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_beMC75nRU2N6W9bqSBbjJQ_23OBuLPB";

/**
 * The origin our email links and Continue with Google return to (phase 1: the main site). It must match the dashboard's
 * Site URL. The dashboard's redirect allow-list is exactly three URLs on this origin: the two below and /auth/callback
 * (Google; built from this origin in src/auth/oauth.ts, OAUTH_CALLBACK_URL). Supabase matches them exactly, query string included.
 */
export const AUTH_REDIRECT_ORIGIN = "https://photobooking-beltram.netlify.app";

/** Where "Confirm my email" lands (signUp's emailRedirectTo). */
export const EMAIL_CONFIRM_URL = "https://photobooking-beltram.netlify.app/auth/confirm";

/** Where the password-reset link lands (resetPasswordForEmail's redirectTo). */
export const PASSWORD_RESET_URL = "https://photobooking-beltram.netlify.app/auth/reset-password";
