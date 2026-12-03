// Where the auth pages may send someone next (contract P1 item 5, PL-6). Owner: supabase-auth-engineer (Jana).
//
// DENY-LISTED (src/auth/**): human-reviewed commits only. Pure: no DOM, no storage, no network, so both the pages and the
// Google PKCE leg (oauth.ts) can use it. The pages re-export it from ./pages/shared for their existing imports.

/** A same-origin path (with its query) or null. Rejects full URLs, "//", backslashes, control characters and the console. */
export function safeNext(raw: string | null | undefined, origin: string): string | null {
  if (typeof raw !== "string" || raw === "" || raw.length > 512) return null;
  if (raw[0] !== "/" || raw[1] === "/" || raw[1] === "\\") return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname).toLowerCase();
  } catch {
    return null;
  }
  if (decoded === "/console" || decoded.startsWith("/console/")) return null;
  const out = `${url.pathname}${url.search}`;
  // Normalization can turn "/.//evil.example" into "//evil.example" (protocol-relative): check the result, not just the input (N-1).
  if (/^\/[\/\\]/.test(out)) return null;
  return out;
}
