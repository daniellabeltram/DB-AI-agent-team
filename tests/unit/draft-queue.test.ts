import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RETRY_PROMPT,
  countDrafts,
  deleteDraft,
  listDrafts,
  promptToSendSavedDrafts,
  registerBackgroundSync,
  saveDraft,
  sendDrafts,
} from "../../src/offline/draft-queue";

const base = { "form-name": "booking", "bot-field": "", name: "Test Client", email: "test@example.com" };

beforeEach(async () => {
  for (const d of await listDrafts()) await deleteDraft(d.id);
  vi.unstubAllGlobals();
});

describe("draft queue", () => {
  it("saves with the booking_ref as id and replaces on a second save", async () => {
    const id = await saveDraft({ ...base, booking_ref: "PB-20261221-K7Q3", notes: "a" });
    expect(id).toBe("PB-20261221-K7Q3");
    await saveDraft({ ...base, booking_ref: "PB-20261221-K7Q3", notes: "b" });
    const all = await listDrafts();
    expect(all).toHaveLength(1);
    expect(all[0]?.fields["notes"]).toBe("b");
    expect(await countDrafts()).toBe(1);
  });

  it("uses a random id when there is no usable booking_ref", async () => {
    const a = await saveDraft({ ...base, booking_ref: "bad ref!" });
    const b = await saveDraft({ ...base });
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(await countDrafts()).toBe(2);
  });

  it("lists oldest first and deletes", async () => {
    await saveDraft({ ...base, booking_ref: "PB-20261221-BBBB" });
    await new Promise((r) => setTimeout(r, 5));
    await saveDraft({ ...base, booking_ref: "PB-20261221-AAAA" });
    expect((await listDrafts()).map((d) => d.id)).toEqual(["PB-20261221-BBBB", "PB-20261221-AAAA"]);
    await deleteDraft("PB-20261221-BBBB");
    expect(await countDrafts()).toBe(1);
  });

  it("sendDrafts posts urlencoded, deletes on 2xx, keeps failures", async () => {
    await saveDraft({ ...base, booking_ref: "PB-20261221-OKAY" });
    await saveDraft({ ...base, booking_ref: "PB-20261221-FAIL" });
    const calls: { body: string; method: string }[] = [];
    const fetchFn = (async (_u: string, init: RequestInit) => {
      calls.push({ body: String(init.body), method: String(init.method) });
      return new Response("", { status: String(init.body).includes("OKAY") ? 200 : 500 });
    }) as unknown as typeof fetch;
    const r = await sendDrafts(fetchFn);
    expect(r).toEqual({ sent: 1, failed: 1 });
    expect(calls.every((c) => c.method === "POST")).toBe(true);
    expect((await listDrafts()).map((d) => d.id)).toEqual(["PB-20261221-FAIL"]);
  });

  it("sendDrafts counts a network error as failed and keeps the draft", async () => {
    await saveDraft({ ...base, booking_ref: "PB-20261221-NETW" });
    const r = await sendDrafts((async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch);
    expect(r).toEqual({ sent: 0, failed: 1 });
    expect(await countDrafts()).toBe(1);
  });

  it("uses Web Locks when available", async () => {
    const request = vi.fn(async (_n: string, cb: () => Promise<unknown>) => cb());
    vi.stubGlobal("navigator", { locks: { request } });
    expect(await sendDrafts((async () => new Response("")) as unknown as typeof fetch)).toEqual({ sent: 0, failed: 0 });
    expect(request).toHaveBeenCalledWith("pb-send-drafts", expect.any(Function));
  });
});

describe("iOS retry prompt", () => {
  const ok = (async () => new Response("")) as unknown as typeof fetch;

  it("does not ask when nothing is saved", async () => {
    const ask = vi.fn(async () => true);
    expect(await promptToSendSavedDrafts(ask, ok)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks 'Send your saved request now?' and sends only after yes", async () => {
    await saveDraft({ ...base, booking_ref: "PB-20261221-PRMT" });
    const no = vi.fn(async () => false);
    expect(await promptToSendSavedDrafts(no, ok)).toBeNull();
    expect(no).toHaveBeenCalledWith(RETRY_PROMPT, 1);
    expect(RETRY_PROMPT).toBe("Send your saved request now?");
    expect(await countDrafts()).toBe(1);
    expect(await promptToSendSavedDrafts(async () => true, ok)).toEqual({ sent: 1, failed: 0 });
    expect(await countDrafts()).toBe(0);
  });
});

describe("registerBackgroundSync", () => {
  it("registers the send-booking tag on Chromium", async () => {
    const register = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve({ sync: { register } }) } });
    expect(await registerBackgroundSync()).toBe(true);
    expect(register).toHaveBeenCalledWith("send-booking");
  });

  it("returns false on iOS (no sync), without a service worker, or on error", async () => {
    vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve({}) } });
    expect(await registerBackgroundSync()).toBe(false);
    vi.stubGlobal("navigator", {});
    expect(await registerBackgroundSync()).toBe(false);
    vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve({ sync: { register: async () => { throw new Error("denied"); } } }) } });
    expect(await registerBackgroundSync()).toBe(false);
  });
});
