// The console's only network code: same-origin calls to /api/console/*. The session cookie is HttpOnly; the
// CSRF token comes from the login response or, after a reload, the readable __Host-csrf cookie.
// Types are imported as types only (src/lib is proposal-editable; console code may not run it).
import type {
  AgentsResponse, ApproveResponse, CancelJobResponse, CreateJobResponse, JobView, LoginResponse, ProposalView,
  RejectResponse,
} from "../lib/contracts";
import { createSseParser } from "./sse";

/** contracts.ts banners plus "server_runtime" (Wave 2 ruling 2b), and the server-written banner sentence. */
export type Banner = ProposalView["banners"][number] | "server_runtime";
export type ConsoleProposal = Omit<ProposalView, "banners"> & {
  banners: Banner[];
  bannerText: string | null;
  commitUrl?: string;
  staleFiles?: string[];
};
export type ConsoleAgents = AgentsResponse & { budget?: { day: string; used: number; limit: number } };
export type ConsoleJob = JobView & { cancelRequested?: boolean };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const GENERIC = "Something went wrong. Please try again.";
let csrfToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

/** Called once by main.ts: what to do when any call finds the session gone. */
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn;
}

function csrfFromCookie(): string | null {
  for (const part of document.cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === "__Host-csrf") return v.join("=") || null;
  }
  return null;
}

async function toError(res: Response): Promise<ApiError> {
  if (res.status === 429) {
    let code = "rate_limited";
    let message = "Too many requests. Wait a minute and try again.";
    try {
      const body = (await res.json()) as { error?: { code?: string; message?: string } };
      if (body.error?.code === "budget_exhausted") {
        code = "budget_exhausted";
        message = body.error.message ?? message;
      }
    } catch {
      // Netlify's rate limiter answers without our JSON body.
    }
    return new ApiError(429, code, message);
  }
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string; details?: unknown; files?: unknown } };
    const e = body.error;
    const list = Array.isArray(e?.details) ? e.details : Array.isArray(e?.files) ? e.files : [];
    return new ApiError(res.status, e?.code ?? "error", typeof e?.message === "string" ? e.message : GENERIC, list.filter((x): x is string => typeof x === "string"));
  } catch {
    return new ApiError(res.status, "error", GENERIC);
  }
}

interface CallOptions {
  method?: "GET" | "POST";
  body?: unknown;
  signal?: AbortSignal;
  /** Login is the one call that must not trigger the "session ended" handler on 401. */
  isLogin?: boolean;
}

async function call(path: string, options: CallOptions = {}): Promise<Response> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET") {
    const token = csrfToken ?? csrfFromCookie();
    if (token) headers["x-csrf-token"] = token;
  }
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal: options.signal ?? AbortSignal.timeout(30_000),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, "network", navigator.onLine ? "The console couldn't reach the server. Try again." : "You're offline. The console needs a connection.");
  }
  if (res.status === 401 && !options.isLogin) {
    onUnauthorized?.();
  }
  if (!res.ok) throw await toError(res);
  return res;
}

const getJson = async <T>(path: string, options?: CallOptions): Promise<T> => (await (await call(path, options)).json()) as T;

export async function login(password: string): Promise<LoginResponse> {
  const r = await getJson<LoginResponse>("/api/console/login", { method: "POST", body: { password }, isLogin: true });
  setCsrfToken(r.csrfToken);
  return r;
}

export async function logout(): Promise<void> {
  await call("/api/console/logout", { method: "POST" });
  setCsrfToken(null);
}

export const listAgents = () => getJson<ConsoleAgents>("/api/console/agents");
export const createJob = (agent: string, task: string) => getJson<CreateJobResponse>("/api/console/jobs", { method: "POST", body: { agent, task } });
export const getJob = (id: string, after: number, signal?: AbortSignal) =>
  getJson<ConsoleJob>(`/api/console/jobs/${encodeURIComponent(id)}?after=${after}`, signal ? { signal } : {});
export const cancelJob = (id: string) => getJson<CancelJobResponse>(`/api/console/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
export const getProposal = (id: string) => getJson<ConsoleProposal>(`/api/console/proposals/${encodeURIComponent(id)}`);
export const approveProposal = (id: string, password: string) =>
  getJson<ApproveResponse>(`/api/console/proposals/${encodeURIComponent(id)}/approve`, { method: "POST", body: { password }, signal: AbortSignal.timeout(60_000) });
export const rejectProposal = (id: string, reason: string) =>
  getJson<RejectResponse>(`/api/console/proposals/${encodeURIComponent(id)}/reject`, { method: "POST", body: reason ? { reason } : {} });

export interface ChatHandlers {
  onText: (text: string) => void;
  onDone: (data: { stopReason: string; fallbackModel?: string }) => void;
  onError: (message: string, code: string) => void;
}

/** POST /api/console/chat and read the SSE stream. Resolves when the stream ends. */
export async function streamChat(agent: string, messages: { role: "user" | "assistant"; content: string }[], handlers: ChatHandlers, signal?: AbortSignal): Promise<void> {
  let finished = false;
  const parse = createSseParser(({ event, data }) => {
    if (event === "text" && typeof data === "string") handlers.onText(data);
    else if (event === "done" && data && typeof data === "object") {
      finished = true;
      const d = data as { stopReason?: unknown; fallbackModel?: unknown };
      handlers.onDone({ stopReason: typeof d.stopReason === "string" ? d.stopReason : "end_turn", ...(typeof d.fallbackModel === "string" ? { fallbackModel: d.fallbackModel } : {}) });
    } else if (event === "error" && data && typeof data === "object") {
      finished = true;
      const d = data as { code?: unknown; message?: unknown };
      handlers.onError(typeof d.message === "string" ? d.message : GENERIC, typeof d.code === "string" ? d.code : "error");
    }
  });
  const res = await call("/api/console/chat", { method: "POST", body: { agent, messages }, signal: signal ?? AbortSignal.timeout(65_000) });
  if (!res.body) throw new ApiError(502, "upstream_error", GENERIC);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parse(value);
  }
  parse("", true);
  if (!finished) handlers.onError("The reply was cut off. Please try again.", "upstream_error");
}
