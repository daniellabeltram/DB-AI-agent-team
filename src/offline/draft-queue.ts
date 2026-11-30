// Offline booking drafts in IndexedDB (D-002: the request still goes to Netlify Forms; this only
// holds an unsent request on the device). A draft is NEVER shown as "Booked": the UI says
// "Saved, not sent yet". Paying the deposit always needs a connection (D-007).
//
// Privacy: a draft holds the client's own form values on their own device only until it is sent;
// it is deleted right after a 2xx from Netlify Forms. Never log draft contents.
// WebKit may evict storage, so this is never the only copy once the request is sent.

/** Must equal DRAFT_DB / DRAFT_STORE in src/sw.ts (a unit test checks it). */
export const DRAFT_DB_NAME = "pb-drafts";
export const DRAFT_STORE = "drafts";
export const SYNC_TAG = "send-booking";
export const RETRY_PROMPT = "Send your saved request now?";
export const SAVED_NOT_SENT = "Saved, not sent yet";

export interface Draft {
  /** The booking_ref when present, so saving twice replaces instead of duplicating. */
  id: string;
  createdAt: number;
  /** Form fields exactly as POSTed to Netlify Forms (form-name and an empty bot-field included). */
  fields: Record<string, string>;
}

export interface FlushResult {
  sent: number;
  failed: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DRAFT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DRAFT_STORE)) req.result.createObjectStore(DRAFT_STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB open failed"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(DRAFT_STORE, mode).objectStore(DRAFT_STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("indexedDB request failed"));
    });
  } finally {
    db.close();
  }
}

/** Save (or replace) a draft. Returns its id. Then call registerBackgroundSync(). */
export async function saveDraft(fields: Record<string, string>): Promise<string> {
  const ref = fields["booking_ref"];
  const id = ref && /^[A-Za-z0-9_-]{1,200}$/.test(ref) ? ref : crypto.randomUUID();
  const draft: Draft = { id, createdAt: Date.now(), fields: { ...fields } };
  await withStore("readwrite", (s) => s.put(draft));
  return id;
}

export async function listDrafts(): Promise<Draft[]> {
  const all = await withStore<Draft[]>("readonly", (s) => s.getAll() as IDBRequest<Draft[]>);
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function countDrafts(): Promise<number> {
  return withStore<number>("readonly", (s) => s.count());
}

export async function deleteDraft(id: string): Promise<void> {
  await withStore("readwrite", (s) => s.delete(id) as IDBRequest<undefined>);
}

/**
 * Ask Chromium for a Background Sync. Returns true when registered. Returns false on iOS/Safari
 * and Firefox (no Background Sync): then use promptToSendSavedDrafts() on the next open.
 */
export async function registerBackgroundSync(): Promise<boolean> {
  try {
    if (!("serviceWorker" in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    const sync = (reg as unknown as { sync?: { register(tag: string): Promise<void> } }).sync;
    if (!sync) return false;
    await sync.register(SYNC_TAG);
    return true;
  } catch {
    return false;
  }
}

/**
 * POST every saved draft to Netlify Forms; delete each one only after a 2xx. Safe to call from
 * the page while the service worker may also be syncing (Web Locks, where available).
 */
export async function sendDrafts(fetchFn: typeof fetch = fetch): Promise<FlushResult> {
  const run = async (): Promise<FlushResult> => {
    const result: FlushResult = { sent: 0, failed: 0 };
    for (const d of await listDrafts()) {
      try {
        const res = await fetchFn("/", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(d.fields).toString(),
        });
        if (!res.ok) throw new Error("not saved");
        await deleteDraft(d.id);
        result.sent++;
      } catch {
        result.failed++;
      }
    }
    return result;
  };
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks ? locks.request("pb-send-drafts", run) : run();
}

/**
 * iOS and any browser without Background Sync: on app open (and when the browser comes back
 * online), if drafts exist, ask "Send your saved request now?" and send on yes.
 * `ask` is the app's own dialog; it must resolve true only after the person taps "Send".
 * Returns null when there was nothing to ask about or the answer was no.
 */
export async function promptToSendSavedDrafts(
  ask: (message: string, count: number) => Promise<boolean>,
  fetchFn: typeof fetch = fetch,
): Promise<FlushResult | null> {
  const count = await countDrafts();
  if (count === 0) return null;
  if (!(await ask(RETRY_PROMPT, count))) return null;
  return sendDrafts(fetchFn);
}
