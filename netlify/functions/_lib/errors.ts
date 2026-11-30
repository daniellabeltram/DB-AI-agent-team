// Shared JSON responses and safe logging for every console function.
// Contract (system-architecture skill): errors are `{ error: { code, message } }` with a correct status.
// Messages are generic: never echo upstream bodies, secrets, request bodies or PII.

export type ErrorCode =
  | "invalid_request"
  | "unsupported_media_type"
  | "payload_too_large"
  | "unauthorized"
  | "login_failed"
  | "forbidden"
  | "csrf_failed"
  | "not_found"
  | "method_not_allowed"
  | "conflict"
  | "stale"
  | "unprocessable"
  | "budget_exhausted"
  | "rate_limited"
  | "server_error"
  | "upstream_error";

/** Header input accepted by `new Headers(...)` (no DOM lib in tsconfig.functions.json). */
export type HeaderInput = ConstructorParameters<typeof Headers>[0];

/**
 * Function responses don't get the netlify.toml [[headers]], so every /api/console/* response sets these
 * itself (Nell, Wave 1). `consoleHeaders()` also suits streamed (SSE) responses in Wave 2.
 */
export const CONSOLE_RESPONSE_HEADERS: Readonly<Record<string, string>> = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};

/** Merges the console security headers into `init` (caller values win, except cache-control stays no-store). */
export function consoleHeaders(init?: HeaderInput): Headers {
  const headers = new Headers(init);
  for (const [k, v] of Object.entries(CONSOLE_RESPONSE_HEADERS)) if (!headers.has(k)) headers.set(k, v);
  headers.set("cache-control", "no-store");
  return headers;
}

export function json(data: unknown, init: { status?: number; headers?: HeaderInput } = {}): Response {
  const headers = consoleHeaders(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

/** An empty response (e.g. 204) with the console headers. */
export function empty(status: number, headers?: HeaderInput): Response {
  return new Response(null, { status, headers: consoleHeaders(headers) });
}

export function jsonError(status: number, code: ErrorCode, message: string, headers?: HeaderInput): Response {
  return json({ error: { code, message } }, { status, headers });
}

/** Thrown inside handlers and turned into a JSON error by `toErrorResponse`. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

/** Anything that isn't an HttpError becomes a generic 500. The original error is logged by name only. */
export function toErrorResponse(err: unknown, where: string): Response {
  if (err instanceof HttpError) return jsonError(err.status, err.code, err.message);
  logEvent("error", { where, kind: err instanceof Error ? err.name : typeof err });
  return jsonError(500, "server_error", "Something went wrong. Please try again.");
}

/** Values allowed in a log line: ids, codes, counts and booleans. Never names, emails, notes or bodies. */
export type LogValue = string | number | boolean | null;

/**
 * One structured log line. Keys are fixed by the caller; string values are cut to 120 characters and
 * stripped of control characters so a crafted value can't forge extra log lines.
 */
export function logEvent(event: string, fields: Record<string, LogValue> = {}): void {
  const clean: Record<string, LogValue> = {};
  for (const [k, v] of Object.entries(fields)) {
    clean[k] = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "?").slice(0, 120) : v;
  }
  console.log(JSON.stringify({ event, ...clean }));
}

/** Reads a JSON body with a size cap and a content-type check. Throws HttpError on bad input. */
export async function readJsonBody(req: Request, maxBytes = 16 * 1024): Promise<unknown> {
  const type = (req.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") throw new HttpError(415, "unsupported_media_type", "Send JSON.");
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) throw new HttpError(413, "payload_too_large", "Request too large.");
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new HttpError(413, "payload_too_large", "Request too large.");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, "invalid_request", "Invalid JSON.");
  }
}

export function methodNotAllowed(allowed: string[]): Response {
  return jsonError(405, "method_not_allowed", "Method not allowed.", { allow: allowed.join(", ") });
}
