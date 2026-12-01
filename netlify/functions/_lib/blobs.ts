// Console state in Netlify Blobs (contract C-4): one site-wide store "console", strong consistency.
// Everything goes through the small `ConsoleStore` interface so tests inject `createMemoryStore()`
// and never touch a real Blobs store. Never store booking data, secrets, raw session ids or raw IPs.
import { getStore } from "@netlify/blobs";

export interface Versioned<T> {
  value: T;
  etag: string | undefined;
}

export interface WriteOptions {
  /** Write only if the key doesn't exist yet. */
  onlyIfNew?: boolean;
  /** Write only if the current etag equals this value. */
  onlyIfMatch?: string;
}

export interface ConsoleStore {
  getJSON<T>(key: string): Promise<Versioned<T> | null>;
  /** Returns `modified: false` when a condition fails (someone else wrote first). */
  setJSON(key: string, value: unknown, options?: WriteOptions): Promise<{ modified: boolean; etag?: string }>;
  delete(key: string): Promise<void>;
  /** All keys under a prefix, sorted. */
  list(prefix: string): Promise<string[]>;
}

export const STORE_NAME = "console";

// ---- keys (C-4). Every id is checked so a crafted value can't escape its prefix. ----

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const HEX64 = /^[a-f0-9]{64}$/;

function assertId(id: string, what: string): string {
  if (!ID.test(id)) throw new Error(`invalid ${what}`);
  return id;
}

export const keys = {
  session: (sidHash: string) => {
    if (!HEX64.test(sidHash)) throw new Error("invalid session hash");
    return `auth/sessions/${sidHash}`;
  },
  lockout: (ipHmac: string) => {
    if (!HEX64.test(ipHmac)) throw new Error("invalid ip hmac");
    return `auth/lockout/${ipHmac}`;
  },
  job: (jobId: string) => `jobs/${assertId(jobId, "job id")}`,
  jobEventsPrefix: (jobId: string) => `jobs/${assertId(jobId, "job id")}/events/`,
  jobEvent: (jobId: string, seq: number) => {
    if (!Number.isInteger(seq) || seq < 0 || seq > 999_999) throw new Error("invalid event seq");
    return `jobs/${assertId(jobId, "job id")}/events/${String(seq).padStart(6, "0")}`;
  },
  jobCheckpoint: (jobId: string) => `jobs/${assertId(jobId, "job id")}/checkpoint`,
  proposal: (proposalId: string) => `proposals/${assertId(proposalId, "proposal id")}`,
  audit: (isoTimestamp: string, id: string) => {
    if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(isoTimestamp)) throw new Error("invalid audit timestamp");
    return `audit/${isoTimestamp}-${assertId(id, "audit id")}`;
  },
  budget: (day: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("invalid budget day");
    return `budget/${day}`;
  },
  /** Wave 2: sliding-window counters for limits Netlify's per-function rateLimit can't express (e.g. job starts). */
  rateWindow: (name: string) => `ratelimit/${assertId(name, "rate window name")}`,
};

// ---- the real store (lazy, one per warm instance) ----

let real: ConsoleStore | undefined;

export function getConsoleStore(): ConsoleStore {
  if (real) return real;
  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  real = {
    async getJSON<T>(key: string) {
      const hit = await store.getWithMetadata(key, { type: "json" });
      return hit ? { value: hit.data as T, etag: hit.etag } : null;
    },
    async setJSON(key, value, options = {}) {
      const res = options.onlyIfMatch !== undefined
        ? await store.setJSON(key, value, { onlyIfMatch: options.onlyIfMatch })
        : options.onlyIfNew
          ? await store.setJSON(key, value, { onlyIfNew: true })
          : await store.setJSON(key, value);
      return res.etag === undefined ? { modified: res.modified } : { modified: res.modified, etag: res.etag };
    },
    async delete(key) {
      await store.delete(key);
    },
    async list(prefix) {
      const out: string[] = [];
      for await (const page of store.list({ prefix, paginate: true })) for (const b of page.blobs) out.push(b.key);
      return out.sort();
    },
  };
  return real;
}

// ---- in-memory store with the same conditional-write semantics (tests and local reasoning) ----

export interface MemoryStore extends ConsoleStore {
  /** Raw view for test assertions. */
  readonly data: Map<string, { json: string; etag: string }>;
}

export function createMemoryStore(): MemoryStore {
  const data = new Map<string, { json: string; etag: string }>();
  let version = 0;
  return {
    data,
    async getJSON<T>(key: string) {
      const hit = data.get(key);
      return hit ? { value: JSON.parse(hit.json) as T, etag: hit.etag } : null;
    },
    async setJSON(key, value, options = {}) {
      const cur = data.get(key);
      if (options.onlyIfNew && cur) return { modified: false };
      if (options.onlyIfMatch !== undefined && cur?.etag !== options.onlyIfMatch) return { modified: false };
      const etag = `"v${++version}"`;
      data.set(key, { json: JSON.stringify(value), etag });
      return { modified: true, etag };
    },
    async delete(key) {
      data.delete(key);
    },
    async list(prefix) {
      return [...data.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
  };
}

// ---- runtime dependencies, injected so tests control the store, env and clock ----

export interface ConsoleDeps {
  store: ConsoleStore;
  /** Reads an env var (Functions scope). Values are never logged or returned. */
  env: (name: string) => string | undefined;
  now: () => number;
}

export function defaultDeps(): ConsoleDeps {
  return { store: getConsoleStore(), env: (name) => process.env[name], now: () => Date.now() };
}

/**
 * Read-modify-write with optimistic concurrency (etag). `update` gets the current value (or null)
 * and returns the new one. Retries on a lost race, then throws so the caller fails closed.
 */
export async function updateJSON<T>(
  store: ConsoleStore,
  key: string,
  update: (current: T | null) => T,
  maxAttempts = 5,
): Promise<T> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const cur = await store.getJSON<T>(key);
    const next = update(cur ? cur.value : null);
    const res = cur?.etag !== undefined
      ? await store.setJSON(key, next, { onlyIfMatch: cur.etag })
      : await store.setJSON(key, next, { onlyIfNew: true });
    if (res.modified) return next;
  }
  throw new Error("blobs: write contention");
}
