import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_DB_NAME, DRAFT_STORE, SYNC_TAG, listDrafts, saveDraft } from "../../src/offline/draft-queue";

const ORIGIN = "https://photobookingteam.example";
type Handler = (e: unknown) => void;
const handlers: Record<string, Handler> = {};
const posted: unknown[] = [];

// ---- minimal Cache Storage stub ---------------------------------------------------------------
class FakeCache {
  map = new Map<string, Response>();
  key = (r: Request | string) => new URL(typeof r === "string" ? r : r.url, ORIGIN).href;
  async match(r: Request | string) {
    return this.map.get(this.key(r))?.clone();
  }
  async put(r: Request | string, res: Response) {
    this.map.set(this.key(r), res);
  }
  async delete(r: Request | string) {
    return this.map.delete(this.key(r));
  }
  async keys() {
    return [...this.map.keys()].map((u) => new Request(u));
  }
}
let stores = new Map<string, FakeCache>();
const cachesStub = {
  open: async (n: string) => {
    if (!stores.has(n)) stores.set(n, new FakeCache());
    return stores.get(n)!;
  },
  keys: async () => [...stores.keys()],
  delete: async (n: string) => stores.delete(n),
  match: async (r: Request | string, o?: { cacheName?: string }) => {
    for (const [n, c] of stores) if (!o?.cacheName || o.cacheName === n) {
      const hit = await c.match(r);
      if (hit) return hit;
    }
    return undefined;
  },
};

interface Result {
  responded: Promise<Response> | null;
  waits: Promise<unknown>[];
}
function dispatchFetch(method: string, url: string, mode = "cors"): Result {
  const r: Result = { responded: null, waits: [] };
  handlers["fetch"]!({
    request: { method, url, mode },
    respondWith: (p: Response | Promise<Response>) => (r.responded = Promise.resolve(p)),
    waitUntil: (p: Promise<unknown>) => r.waits.push(p),
  });
  return r;
}

let netCalls: string[] = [];
let netImpl: (url: string, init?: RequestInit) => Promise<Response>;
const html = '<html><script type="module" src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index-abc.css"></html>';

beforeAll(async () => {
  vi.stubGlobal("self", {
    location: new URL(ORIGIN),
    registration: {},
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined), matchAll: async () => [{ postMessage: (m: unknown) => posted.push(m) }] },
    addEventListener: (t: string, h: Handler) => (handlers[t] = h),
  });
  vi.stubGlobal("caches", cachesStub);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? new URL(input, ORIGIN).href : input instanceof URL ? input.href : input.url;
    netCalls.push(`${init?.method ?? "GET"} ${url}`);
    return netImpl(url, init);
  });
  await import("../../src/sw");
});

beforeEach(() => {
  stores = new Map();
  netCalls = [];
  posted.length = 0;
  netImpl = async (url) => {
    const isPage = !new URL(url).pathname.startsWith("/assets/") && !url.includes("/icons/") && !url.includes("manifest");
    return new Response(isPage ? html : "x", {
      status: 200,
      headers: { "content-type": isPage ? "text/html" : "application/javascript" },
    });
  };
});
afterEach(() => vi.useRealTimers());

describe("sw routing: bypass", () => {
  const bypass: [string, string, string?][] = [
    ["POST", `${ORIGIN}/`],
    ["POST", `${ORIGIN}/api/console/chat`],
    ["GET", `${ORIGIN}/console`],
    ["GET", `${ORIGIN}/console/`, "navigate"],
    ["GET", `${ORIGIN}/api/console/agents`],
    ["GET", "https://buy.stripe.com/test_abc?client_reference_id=PB-20261221-K7Q3", "navigate"],
    ["GET", "https://api.open-meteo.com/v1/forecast"],
    ["GET", `${ORIGIN}/api/other`],
    ["GET", `${ORIGIN}/.netlify/functions/forecast`],
    ["GET", `${ORIGIN}/sw.js`],
    ["PUT", `${ORIGIN}/api/forecast`],
    ["GET", `${ORIGIN}/login`, "navigate"],
    ["GET", `${ORIGIN}/login/`, "navigate"],
    ["GET", `${ORIGIN}/signup`, "navigate"],
    ["GET", `${ORIGIN}/account`, "navigate"],
    ["GET", `${ORIGIN}/account/bookings`, "navigate"],
    ["GET", `${ORIGIN}/auth`, "navigate"],
    ["GET", `${ORIGIN}/auth/callback`, "navigate"],
    ["GET", `${ORIGIN}/auth/confirm?token_hash=abc&type=signup`, "navigate"],
    ["GET", `${ORIGIN}/?token_hash=abc&type=recovery`, "navigate"],
    ["GET", `${ORIGIN}/book?code=pkce123`, "navigate"],
    ["GET", `${ORIGIN}/?access_token=a`, "navigate"],
    ["GET", `${ORIGIN}/?refresh_token=r`, "navigate"],
    ["GET", `${ORIGIN}/?error=access_denied`, "navigate"],
    ["GET", `${ORIGIN}/?error_description=Link+expired`, "navigate"],
    ["GET", `${ORIGIN}/assets/index-abc.js?code=1`],
    // D-010 R1-15: the booking reply page (its own entry) is never served from or stored in the shell cache
    ["GET", `${ORIGIN}/reply`, "navigate"],
    ["GET", `${ORIGIN}/reply.html`, "navigate"],
    ["GET", `${ORIGIN}/reply/`, "navigate"],
    ["GET", `${ORIGIN}/reply`],
    ["GET", `${ORIGIN}/reply.html`],
  ];
  for (const [method, url, mode] of bypass) {
    it(`${method} ${url.replace(ORIGIN, "")} never gets respondWith`, () => {
      const r = dispatchFetch(method, url, mode);
      expect(r.responded).toBeNull();
      expect(netCalls).toEqual([]);
    });
  }
  it("unknown same-origin GET (not shell, not asset) is bypassed", () => {
    expect(dispatchFetch("GET", `${ORIGIN}/favicon.ico`).responded).toBeNull();
  });
  it("look-alike paths and harmless query strings are still handled", () => {
    for (const u of ["/accounts", "/authors", "/loginx", "/?code_of_conduct=1", "/book?date=2026-12-21&errors=0", "/replyx", "/replies"]) {
      expect(dispatchFetch("GET", `${ORIGIN}${u}`, "navigate").responded, u).not.toBeNull();
    }
  });
  it("/ and /book navigations are still handled", async () => {
    for (const u of ["/", "/book"]) {
      const r = dispatchFetch("GET", `${ORIGIN}${u}`, "navigate");
      expect(r.responded, u).not.toBeNull();
      await r.responded;
      await Promise.all(r.waits);
    }
  });
});

describe("sw routing: /reply (D-010 R1-15)", () => {
  it("offline, /reply gets no navigation fallback to the cached shell, and nothing is stored", async () => {
    const online = dispatchFetch("GET", `${ORIGIN}/`, "navigate");
    await online.responded;
    await Promise.all(online.waits);
    const before = [...stores.get("pb-shell-v1")!.map.keys()].sort();
    netImpl = async () => {
      throw new TypeError("offline");
    };
    netCalls = [];
    for (const u of ["/reply", "/reply.html"]) expect(dispatchFetch("GET", `${ORIGIN}${u}`, "navigate").responded, u).toBeNull();
    expect(netCalls).toEqual([]);
    expect([...stores.get("pb-shell-v1")!.map.keys()].sort()).toEqual(before);
  });
});

describe("sw routing: handled", () => {
  it("navigation is network-first and stores the shell under / plus its assets", async () => {
    const r = dispatchFetch("GET", `${ORIGIN}/book?x=1`, "navigate");
    const res = await r.responded!;
    expect(await res.text()).toContain("/assets/index-abc.js");
    await Promise.all(r.waits);
    const shell = stores.get("pb-shell-v1")!;
    expect([...shell.map.keys()].sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/assets/index-abc.css`, `${ORIGIN}/assets/index-abc.js`]);
  });

  it("offline navigation returns the cached shell", async () => {
    const online = dispatchFetch("GET", `${ORIGIN}/planner`, "navigate");
    await online.responded;
    await Promise.all(online.waits);
    netImpl = async () => {
      throw new TypeError("offline");
    };
    const res = await dispatchFetch("GET", `${ORIGIN}/planner`, "navigate").responded!;
    expect(await res.text()).toContain("/assets/index-abc.js");
  });

  it("slow network falls back to the cached shell after the timeout", async () => {
    const online = dispatchFetch("GET", `${ORIGIN}/`, "navigate");
    await online.responded;
    await Promise.all(online.waits);
    vi.useFakeTimers();
    netImpl = () => new Promise(() => undefined);
    const p = dispatchFetch("GET", `${ORIGIN}/`, "navigate").responded!;
    await vi.advanceTimersByTimeAsync(4100);
    expect(await (await p).text()).toContain("/assets/index-abc.js");
  });

  it("precached assets are served cache-first; other assets pass through without being stored", async () => {
    const online = dispatchFetch("GET", `${ORIGIN}/`, "navigate");
    await online.responded;
    await Promise.all(online.waits);
    netCalls = [];
    const hit = await dispatchFetch("GET", `${ORIGIN}/assets/index-abc.js`).responded!;
    expect(hit.status).toBe(200);
    expect(netCalls).toEqual([]);
    await dispatchFetch("GET", `${ORIGIN}/assets/main-lazy.js`).responded!;
    expect(netCalls).toEqual([`GET ${ORIGIN}/assets/main-lazy.js`]);
    expect(stores.get("pb-shell-v1")!.map.has(`${ORIGIN}/assets/main-lazy.js`)).toBe(false);
  });

  it("assets the new shell no longer references are pruned", async () => {
    const a = dispatchFetch("GET", `${ORIGIN}/`, "navigate");
    await a.responded;
    await Promise.all(a.waits);
    netImpl = async (url) =>
      new Response(url.endsWith("/") ? '<script src="/assets/index-new.js"></script>' : "y", {
        headers: { "content-type": url.endsWith("/") ? "text/html" : "text/javascript" },
      });
    const b = dispatchFetch("GET", `${ORIGIN}/`, "navigate");
    await b.responded;
    await Promise.all(b.waits);
    const keys = [...stores.get("pb-shell-v1")!.map.keys()];
    expect(keys).toContain(`${ORIGIN}/assets/index-new.js`);
    expect(keys).not.toContain(`${ORIGIN}/assets/index-abc.js`);
  });

  it("redirected or non-HTML navigations are not stored as the shell", async () => {
    netImpl = async () => new Response("{}", { headers: { "content-type": "application/json" } });
    const r = dispatchFetch("GET", `${ORIGIN}/x`, "navigate");
    await r.responded;
    await Promise.all(r.waits);
    expect(stores.get("pb-shell-v1")?.map.size ?? 0).toBe(0);
  });
});

describe("sw routing: forecast", () => {
  const url = `${ORIGIN}/api/forecast?location=boynton-beach&date=2026-12-21`;
  beforeEach(() => {
    netImpl = async () => new Response('{"ok":1}', { headers: { "content-type": "application/json" } });
  });

  it("is network-first and falls back to the cache offline, with x-sw-cached-at", async () => {
    const a = dispatchFetch("GET", url);
    expect(await (await a.responded!).text()).toBe('{"ok":1}');
    await Promise.all(a.waits);
    netImpl = async () => {
      throw new TypeError("offline");
    };
    const res = await dispatchFetch("GET", url).responded!;
    expect(await res.text()).toBe('{"ok":1}');
    expect(Number(res.headers.get("x-sw-cached-at"))).toBeGreaterThan(0);
  });

  it("does not serve a cached forecast older than 3 hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    const a = dispatchFetch("GET", url);
    await a.responded;
    await Promise.all(a.waits);
    netImpl = async () => {
      throw new TypeError("offline");
    };
    vi.setSystemTime(new Date("2026-12-01T14:59:00Z"));
    expect((await dispatchFetch("GET", url).responded!).status).toBe(200);
    vi.setSystemTime(new Date("2026-12-01T15:01:00Z"));
    await expect(dispatchFetch("GET", url).responded!).rejects.toThrow("offline");
  });

  it("does not cache error responses", async () => {
    netImpl = async () => new Response("{}", { status: 502 });
    const a = dispatchFetch("GET", url);
    expect((await a.responded!).status).toBe(502);
    await Promise.all(a.waits);
    expect(stores.get("pb-forecast-v1")?.map.size ?? 0).toBe(0);
  });
});

describe("sw: nothing private ever lands in Cache Storage", () => {
  it("after a mixed session no cache key mentions /console, /api/console, auth, tokens, POST or stripe", async () => {
    for (const [m, u, mode] of [
      ["GET", `${ORIGIN}/`, "navigate"],
      ["GET", `${ORIGIN}/login`, "navigate"],
      ["GET", `${ORIGIN}/signup`, "navigate"],
      ["GET", `${ORIGIN}/account`, "navigate"],
      ["GET", `${ORIGIN}/auth/confirm?token_hash=abc&type=signup`, "navigate"],
      ["GET", `${ORIGIN}/?code=pkce123`, "navigate"],
      ["GET", `${ORIGIN}/?access_token=a&refresh_token=r`, "navigate"],
      ["GET", `${ORIGIN}/?error=access_denied&error_description=x`, "navigate"],
      ["GET", `${ORIGIN}/console`, "navigate"],
      ["GET", `${ORIGIN}/api/console/agents`, "cors"],
      ["POST", `${ORIGIN}/`, "cors"],
      ["GET", "https://buy.stripe.com/test_x", "navigate"],
      ["GET", `${ORIGIN}/api/forecast?location=boynton-beach&date=2026-12-21`, "cors"],
    ] as const) {
      const r = dispatchFetch(m, u, mode);
      await r.responded;
      await Promise.all(r.waits);
    }
    const all = [...stores.values()].flatMap((c) => [...c.map.keys()]);
    expect(all.length).toBeGreaterThan(0);
    for (const k of all) {
      expect(k).not.toMatch(/console|stripe/);
      expect(k).not.toMatch(/\/(login|signup|account|auth)(\/|\?|$)|token_hash|[?&](code|access_token|refresh_token|error|error_description)=/);
    }
  });
});

describe("sw lifecycle", () => {
  it("activate deletes old pb- caches only", async () => {
    await cachesStub.open("pb-shell-v0");
    await cachesStub.open("other-app");
    await cachesStub.open("pb-shell-v1");
    const waits: Promise<unknown>[] = [];
    handlers["activate"]!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    expect([...stores.keys()].sort()).toEqual(["other-app", "pb-shell-v1"]);
  });

  it("only skips waiting on the SKIP_WAITING message", async () => {
    const skip = (self as unknown as { skipWaiting: ReturnType<typeof vi.fn> }).skipWaiting;
    skip.mockClear();
    handlers["message"]!({ data: { type: "nope" }, waitUntil: () => undefined });
    expect(skip).not.toHaveBeenCalled();
    handlers["message"]!({ data: { type: "SKIP_WAITING" }, waitUntil: () => undefined });
    expect(skip).toHaveBeenCalledOnce();
  });

  it("install precaches the shell, icons and manifest", async () => {
    const waits: Promise<unknown>[] = [];
    handlers["install"]!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    const keys = [...stores.get("pb-shell-v1")!.map.keys()];
    expect(keys).toContain(`${ORIGIN}/icons/icon-192.png`);
    expect(keys).toContain(`${ORIGIN}/manifest.webmanifest`);
    expect(keys).toContain(`${ORIGIN}/assets/index-abc.js`);
  });
});

describe("sw background sync", () => {
  const fields = { "form-name": "booking", "bot-field": "", booking_ref: "PB-20261221-K7Q3", name: "Test Client", email: "test@example.com" };
  const sync = (tag: string) => {
    const waits: Promise<unknown>[] = [];
    handlers["sync"]!({ tag, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    return waits;
  };

  it("keeps its IndexedDB names and tag in step with draft-queue.ts", () => {
    const src = readFileSync(new URL("../../src/sw.ts", import.meta.url), "utf8");
    expect(src).toContain(`const DRAFT_DB = "${DRAFT_DB_NAME}";`);
    expect(src).toContain(`const DRAFT_STORE = "${DRAFT_STORE}";`);
    expect(src).toContain(`const SYNC_TAG = "${SYNC_TAG}";`);
  });

  it("ignores other tags", () => {
    expect(sync("something-else")).toEqual([]);
  });

  it("POSTs a saved draft as urlencoded form data, deletes it on 2xx and tells the page", async () => {
    await saveDraft(fields);
    let body = "";
    netImpl = async (_u, init) => {
      body = String(init?.body);
      expect((init?.headers as Record<string, string>)["Content-Type"]).toBe("application/x-www-form-urlencoded");
      return new Response("ok");
    };
    await Promise.all(sync("send-booking"));
    expect(new URLSearchParams(body).get("form-name")).toBe("booking");
    expect(new URLSearchParams(body).get("bot-field")).toBe("");
    expect(netCalls).toEqual([`POST ${ORIGIN}/`]);
    expect(await listDrafts()).toEqual([]);
    expect(posted).toEqual([{ type: "drafts-sent", sent: 1 }]);
  });

  it("keeps the draft and rejects (so the browser retries) when the send fails", async () => {
    await saveDraft({ ...fields, booking_ref: "PB-20261222-AAAA" });
    netImpl = async () => new Response("no", { status: 500 });
    await expect(Promise.all(sync("send-booking"))).rejects.toThrow();
    expect((await listDrafts()).map((d) => d.id)).toEqual(["PB-20261222-AAAA"]);
    netImpl = async () => new Response("ok");
    await Promise.all(sync("send-booking"));
    expect(await listDrafts()).toEqual([]);
  });
});
