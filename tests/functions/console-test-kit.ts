// Shared fakes for the Wave 2 console tests. No real Claude, GitHub or Blobs: an in-memory store, a scripted
// Claude caller, an in-memory GitHub client, and a recorded fetch mock for the real GitHub client.
// Synthetic values only.
import type { BetaContentBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { AgentDefinition } from "../../netlify/functions/_lib/agents";
import { createSession } from "../../netlify/functions/_lib/auth";
import { createMemoryStore, type ConsoleDeps, type MemoryStore } from "../../netlify/functions/_lib/blobs";
import type { CallOptions, ClaudeCaller, ClaudeRequest, ClaudeResult } from "../../netlify/functions/_lib/claude";
import type { CommitPlan, CommitOutcome, FileAtCommit, GitHubClient } from "../../netlify/functions/_lib/github";

export const SITE = "https://console.example.test";
export const SECRET = "test-session-secret-0123456789abcdefghijklmnop"; // synthetic
export const JOB_SECRET = "test-job-invoke-secret-0123456789abcdefghij"; // synthetic
export const IP = "203.0.113.20"; // TEST-NET-3
export const BASE_SHA = "a".repeat(40);
export const HEAD_SHA = "b".repeat(40);

export interface Kit {
  deps: ConsoleDeps;
  store: MemoryStore;
  env: Record<string, string | undefined>;
  advance: (ms: number) => number;
  setNow: (ms: number) => void;
}

export function makeKit(env: Record<string, string | undefined> = {}, start = Date.parse("2026-12-01T15:00:00Z")): Kit {
  let now = start;
  const store = createMemoryStore();
  const full: Record<string, string | undefined> = {
    SESSION_SECRET: SECRET, URL: SITE, CLAUDE_DAILY_TOKEN_BUDGET: "1000000", JOB_INVOKE_SECRET: JOB_SECRET,
    GITHUB_TOKEN: "test-token-not-real", GITHUB_OWNER: "example-owner", GITHUB_REPO: "example-repo", GITHUB_BRANCH: "main",
    ...env,
  };
  return {
    store,
    env: full,
    deps: { store, env: (n) => full[n], now: () => now },
    advance: (ms) => (now += ms),
    setNow: (ms) => void (now = ms),
  };
}

export async function signedIn(deps: ConsoleDeps) {
  const { session, setCookies } = await createSession(deps);
  return { cookie: setCookies[0]!.split(";")[0]!, csrf: session.csrfToken };
}

export interface ReqOptions {
  method?: string;
  cookie?: string;
  csrf?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

/** A same-origin browser request (Sec-Fetch-Site + Origin), optionally signed in and with CSRF. */
export function consoleReq(path: string, o: ReqOptions = {}): Request {
  const method = o.method ?? "GET";
  const headers: Record<string, string> = { "sec-fetch-site": "same-origin", ...(method !== "GET" ? { origin: SITE } : {}) };
  if (o.cookie) headers.cookie = o.cookie;
  if (o.csrf) headers["x-csrf-token"] = o.csrf;
  if (o.body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${SITE}${path}`, {
    method,
    headers: { ...headers, ...o.headers },
    ...(o.body !== undefined ? { body: typeof o.body === "string" ? o.body : JSON.stringify(o.body) } : {}),
  });
}

export function fakeAgent(over: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    name: "frontend-engineer", persona: "Piper", model: "claude-sonnet-5-5", effort: "medium",
    personality: "You are **Piper**: a synthetic test agent.", systemPrompt: "## Personality\nYou are **Piper**: a synthetic test agent.",
    skills: [], ...over,
  };
}

export const findAgentFor = (...agents: AgentDefinition[]) => async (name: string) => agents.find((a) => a.name === name);

// ---------------------------------------------------------------- scripted Claude

export const text = (t: string): BetaContentBlock => ({ type: "text", text: t, citations: null } as BetaContentBlock);
export const toolUse = (id: string, name: string, input: unknown): BetaContentBlock =>
  ({ type: "tool_use", id, name, input, caller: { type: "direct" } } as unknown as BetaContentBlock);

export function turn(stopReason: string, content: BetaContentBlock[], over: Partial<ClaudeResult> = {}): ClaudeResult {
  return { content, stopReason, usage: { input_tokens: 100, output_tokens: 50 }, model: "claude-sonnet-5-5", ...over };
}

export interface ScriptedClaude {
  caller: ClaudeCaller;
  requests: ClaudeRequest[];
  options: CallOptions[];
}

/** Returns the scripted turns in order (a function entry can throw or inspect the request). */
export function scriptedClaude(turns: Array<ClaudeResult | ((req: ClaudeRequest, opts: CallOptions) => Promise<ClaudeResult> | ClaudeResult)>): ScriptedClaude {
  const requests: ClaudeRequest[] = [];
  const options: CallOptions[] = [];
  let i = 0;
  const caller: ClaudeCaller = async (req, opts = {}) => {
    // Snapshot: the runner reuses its arrays between calls.
    requests.push(JSON.parse(JSON.stringify(req)) as ClaudeRequest);
    options.push(opts);
    const next = turns[i++];
    if (!next) throw new Error(`scripted Claude has no turn ${i}`);
    return typeof next === "function" ? next(req, opts) : next;
  };
  return { caller, requests, options };
}

// ---------------------------------------------------------------- in-memory GitHub (jobs)

export interface MemoryGitHub extends GitHubClient {
  reads: string[];
  writes: CommitPlan[];
}

export function memoryGitHub(files: Record<string, string>, head = BASE_SHA): MemoryGitHub {
  const reads: string[] = [];
  const writes: CommitPlan[] = [];
  return {
    reads, writes,
    config: { token: "x", owner: "example-owner", repo: "example-repo", branch: "main" },
    headSha: async () => head,
    listFiles: async () => ({ paths: Object.keys(files).sort(), truncated: false }),
    readFile: async (path: string): Promise<FileAtCommit | null> => {
      reads.push(path);
      const t = files[path];
      return t === undefined ? null : { path, text: t, bytes: Buffer.byteLength(t) };
    },
    changedFiles: async () => [],
    commitProposal: async (plan: CommitPlan): Promise<CommitOutcome> => {
      writes.push(plan);
      throw new Error("jobs must never commit");
    },
  };
}

// ---------------------------------------------------------------- recorded fetch for the real GitHub client

export interface GhCall {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
}

export interface GhMockOptions {
  /** Successive heads returned by GET git/ref (the last repeats). */
  heads?: string[];
  compare?: { status: string; files: string[] };
  /** Status for PATCH ref; an array gives successive statuses. */
  refStatus?: number | number[];
  /** Status for every call of this op name. */
  failWith?: { match: RegExp; status: number };
  contents?: Record<string, string>;
  tree?: Array<{ path: string; mode: string; type: string }>;
}

export function githubFetch(o: GhMockOptions = {}) {
  const calls: GhCall[] = [];
  const heads = o.heads ?? [BASE_SHA];
  const refStatuses = Array.isArray(o.refStatus) ? [...o.refStatus] : [o.refStatus ?? 200];
  let headIdx = 0, commitN = 0;
  const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "x-github-request-id": "REQ1" } });
  const fetchImpl = async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const path = url.pathname.replace(/^\/repos\/example-owner\/example-repo/, "") + url.search;
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path, body, headers: init.headers as Record<string, string> });
    if (o.failWith && o.failWith.match.test(`${method} ${path}`)) return json(o.failWith.status, { message: "upstream secret detail" });
    if (method === "GET" && path === "/git/ref/heads/main") {
      const sha = heads[Math.min(headIdx++, heads.length - 1)]!;
      return json(200, { object: { sha } });
    }
    if (method === "GET" && path.startsWith("/compare/")) {
      const c = o.compare ?? { status: "ahead", files: [] };
      return json(200, { status: c.status, files: c.files.map((filename) => ({ filename })) });
    }
    if (method === "GET" && path.startsWith("/git/commits/")) return json(200, { tree: { sha: "c".repeat(40) } });
    if (method === "GET" && path.startsWith("/git/trees/")) return json(200, { tree: o.tree ?? [], truncated: false });
    if (method === "GET" && path.startsWith("/contents/")) {
      const p = decodeURIComponent(url.pathname.replace(/^.*\/contents\//, ""));
      const t = o.contents?.[p];
      if (t === undefined) return json(404, { message: "Not Found" });
      return json(200, { type: "file", size: Buffer.byteLength(t), encoding: "base64", content: Buffer.from(t).toString("base64") });
    }
    if (method === "POST" && path === "/git/trees") return json(201, { sha: "d".repeat(40) });
    if (method === "POST" && path === "/git/commits") return json(201, { sha: String(++commitN).repeat(40).slice(0, 40).replace(/[^0-9a-f]/g, "e") });
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      const status = refStatuses.length > 1 ? refStatuses.shift()! : refStatuses[0]!;
      return status === 200 ? json(200, { object: { sha: (body as { sha: string }).sha } }) : json(status, { message: "Update is not a fast forward" });
    }
    return json(500, { message: `unexpected ${method} ${path}` });
  };
  return { fetchImpl, calls, writes: () => calls.filter((c) => c.method !== "GET") };
}
