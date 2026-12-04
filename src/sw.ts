// Service worker (human-reviewed only: deny-listed for Agent Console proposals).
// Built on its own to dist/sw.js, so this file is self-contained: NO imports and NO exports.
//
// Routes (see knowledge/mobile-pwa-expert/docs/service-worker.md):
//   shell (navigations, entry assets, icons, manifest) -> precache; navigations are network-first
//   GET /api/forecast                                   -> network-first, cache fallback <= 3 h
//   everything else (POST /, buy.stripe.com, /console*, /api/console/*, /login, /signup, /account*,
//   /auth/*, any URL with token_hash/code/access_token/refresh_token/error[_description] in its query,
//   /reply and /reply.html (D-010 R1-15), other APIs, other origins)
//     -> BYPASS: respondWith() is never called, so the browser handles it as if no worker existed.

// Makes this file a module for TypeScript only; Rollup emits no export statement for it.
export {};

interface SwEvent {
  waitUntil(p: Promise<unknown>): void;
}
interface SwFetchEvent extends SwEvent {
  request: Request;
  respondWith(r: Response | Promise<Response>): void;
}
interface SwMessageEvent extends SwEvent {
  data: unknown;
}
interface SwSyncEvent extends SwEvent {
  tag: string;
}
interface SwScope {
  location: Location;
  registration: unknown;
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
    matchAll(o?: { type?: string; includeUncontrolled?: boolean }): Promise<{ postMessage(m: unknown): void }[]>;
  };
  addEventListener(type: "install" | "activate", l: (e: SwEvent) => void): void;
  addEventListener(type: "fetch", l: (e: SwFetchEvent) => void): void;
  addEventListener(type: "message", l: (e: SwMessageEvent) => void): void;
  addEventListener(type: "sync", l: (e: SwSyncEvent) => void): void;
}

const sw = self as unknown as SwScope;

const VERSION = "v1";
const SHELL_CACHE = `pb-shell-${VERSION}`;
const FORECAST_CACHE = `pb-forecast-${VERSION}`;
const FORECAST_MAX_AGE_MS = 3 * 60 * 60 * 1000; // 3 h
const NAVIGATION_TIMEOUT_MS = 4000;
const CACHED_AT_HEADER = "x-sw-cached-at";
const SYNC_TAG = "send-booking";

// Must equal DRAFT_DB_NAME / DRAFT_STORE in src/offline/draft-queue.ts (a unit test checks this).
const DRAFT_DB = "pb-drafts";
const DRAFT_STORE = "drafts";

const STATIC_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon-180.png",
];

type Route = "bypass" | "navigate" | "asset" | "forecast";

// Account pages and auth callbacks (Supabase email links, OAuth returns) are private and carry
// one-time tokens: the worker must never answer or store them.
const AUTH_PATHS = ["/login", "/signup", "/account", "/auth"];
const AUTH_PARAMS = ["token_hash", "code", "access_token", "refresh_token", "error", "error_code", "error_description"];

function isAuthPath(p: string): boolean {
  return AUTH_PATHS.some((a) => p === a || p.startsWith(`${a}/`));
}

// D-010 R1-15: the booking reply page is its own entry (reply.html, deny-listed src/reply/**). Its
// navigations are never answered from the shell cache (no navigation fallback to index.html) and never
// stored. The fragment that carries the client's details is never part of a request URL anyway.
function isReplyPath(p: string): boolean {
  return p === "/reply" || p === "/reply.html" || p.startsWith("/reply/");
}

function hasAuthParam(url: URL): boolean {
  return AUTH_PARAMS.some((k) => url.searchParams.has(k));
}

function routeFor(req: Request): Route {
  if (req.method !== "GET") return "bypass"; // POST / (Netlify Forms) is never touched
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return "bypass";
  }
  if (url.origin !== sw.location.origin) return "bypass"; // buy.stripe.com, open-meteo, ...
  const p = url.pathname;
  if (p.startsWith("/console") || p.startsWith("/api/console")) return "bypass"; // private
  if (p === "/sw.js" || p.startsWith("/.netlify/")) return "bypass";
  if (isAuthPath(p) || hasAuthParam(url)) return "bypass"; // client accounts: the network only, never stored
  if (isReplyPath(p)) return "bypass"; // booking reply page: the network only, never stored (R1-15)
  if (p === "/api/forecast") return "forecast";
  if (p.startsWith("/api/")) return "bypass";
  if (req.mode === "navigate") return "navigate";
  if (p.startsWith("/assets/") || STATIC_SHELL.includes(p)) return "asset";
  return "bypass";
}

// ---- shell helpers --------------------------------------------------------------------------

function assetUrlsIn(html: string): string[] {
  const found = new Set<string>();
  const re = /(?:src|href)=["'](\/assets\/[^"'?#\s]+)["']/g;
  for (let m = re.exec(html); m; m = re.exec(html)) if (m[1]) found.add(m[1]);
  return [...found];
}

// Cache the HTML shell under "/" plus the assets it references (never lazy chunks, so the
// lazy-loaded console code is never stored), and drop assets the new shell no longer uses.
async function storeShell(html: string, shellResponse: Response | null): Promise<void> {
  const cache = await caches.open(SHELL_CACHE);
  if (shellResponse) await cache.put("/", shellResponse);
  const wanted = assetUrlsIn(html);
  await Promise.all(
    wanted.map(async (u) => {
      if (await cache.match(u)) return;
      try {
        const r = await fetch(u);
        if (r.ok) await cache.put(u, r);
      } catch {
        /* offline now: it will be fetched on the next navigation */
      }
    }),
  );
  for (const key of await cache.keys()) {
    const p = new URL(key.url).pathname;
    if (p.startsWith("/assets/") && !wanted.includes(p)) await cache.delete(key);
  }
}

async function precache(): Promise<void> {
  const cache = await caches.open(SHELL_CACHE);
  const res = await fetch("/", { cache: "reload" });
  if (!res.ok) throw new Error("shell fetch failed");
  const html = await res.clone().text();
  await cache.put("/", res);
  await Promise.all(
    STATIC_SHELL.filter((u) => u !== "/").map(async (u) => {
      try {
        const r = await fetch(u, { cache: "reload" });
        if (r.ok) await cache.put(u, r);
      } catch {
        /* optional */
      }
    }),
  );
  await storeShell(html, null);
}

async function navigate(event: SwFetchEvent): Promise<Response> {
  const req = event.request;
  const cached = () => caches.match("/", { cacheName: SHELL_CACHE });
  const network = fetch(req).then(
    (res) => {
      const isHtml = (res.headers.get("content-type") ?? "").includes("text/html");
      if (res.ok && !res.redirected && isHtml) {
        const forText = res.clone(); // clone now: the page consumes `res` right after we return
        const forCache = res.clone();
        event.waitUntil(forText.text().then((html) => storeShell(html, forCache)));
      }
      return res;
    },
    async () => (await cached()) ?? Response.error(),
  );
  const have = await cached();
  if (!have) return network;
  const timeout = new Promise<Response>((resolve) => setTimeout(() => resolve(have), NAVIGATION_TIMEOUT_MS));
  return Promise.race([network, timeout]);
}

async function assetFirst(req: Request): Promise<Response> {
  const hit = await caches.match(req, { cacheName: SHELL_CACHE });
  return hit ?? fetch(req); // not in the precached set (e.g. a lazy chunk): pass through, don't store
}

async function forecast(event: SwFetchEvent): Promise<Response> {
  const req = event.request;
  const cache = await caches.open(FORECAST_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) {
      const headers = new Headers(res.headers);
      headers.set(CACHED_AT_HEADER, String(Date.now()));
      const stored = new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers });
      event.waitUntil(cache.put(req, stored));
    }
    return res;
  } catch (err) {
    const hit = await cache.match(req);
    const at = Number(hit?.headers.get(CACHED_AT_HEADER) ?? 0);
    if (hit && Date.now() - at <= FORECAST_MAX_AGE_MS) return hit; // page reads x-sw-cached-at
    if (hit) await cache.delete(req);
    throw err;
  }
}

// ---- lifecycle ------------------------------------------------------------------------------

sw.addEventListener("install", (event) => {
  event.waitUntil(precache()); // no skipWaiting here: the page offers "Update available -> Reload"
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, FORECAST_CACHE]);
      for (const key of await caches.keys()) if (key.startsWith("pb-") && !keep.has(key)) await caches.delete(key);
      await sw.clients.claim();
    })(),
  );
});

sw.addEventListener("message", (event) => {
  const d = event.data as { type?: string } | null;
  if (d && d.type === "SKIP_WAITING") void sw.skipWaiting();
});

sw.addEventListener("fetch", (event) => {
  const route = routeFor(event.request);
  if (route === "bypass") return; // no respondWith: normal browser handling
  if (route === "navigate") event.respondWith(navigate(event));
  else if (route === "asset") event.respondWith(assetFirst(event.request));
  else event.respondWith(forecast(event));
});

// ---- Background Sync: send saved booking drafts (Chromium only) -----------------------------

interface Draft {
  id: string;
  fields: Record<string, string>;
}

function openDrafts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DRAFT_DB, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(DRAFT_STORE)) open.result.createObjectStore(DRAFT_STORE, { keyPath: "id" });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

function idb<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(DRAFT_STORE, mode).objectStore(DRAFT_STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function sendDrafts(): Promise<number> {
  const db = await openDrafts();
  try {
    const drafts = await idb<Draft[]>(db, "readonly", (s) => s.getAll() as IDBRequest<Draft[]>);
    let sent = 0;
    let failed = 0;
    for (const d of drafts) {
      try {
        const res = await fetch("/", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(d.fields).toString(),
        });
        if (!res.ok) throw new Error("not saved");
        await idb(db, "readwrite", (s) => s.delete(d.id));
        sent++;
      } catch {
        failed++;
      }
    }
    if (sent > 0) for (const c of await sw.clients.matchAll({ type: "window" })) c.postMessage({ type: "drafts-sent", sent });
    if (failed > 0) throw new Error("some drafts not sent"); // makes the browser retry the sync
    return sent;
  } finally {
    db.close();
  }
}

sw.addEventListener("sync", (event) => {
  if (event.tag !== SYNC_TAG) return;
  // One sender at a time (the page may also be flushing): Web Locks where available.
  const run = () => sendDrafts();
  event.waitUntil(navigator.locks ? navigator.locks.request("pb-send-drafts", run) : run());
});
