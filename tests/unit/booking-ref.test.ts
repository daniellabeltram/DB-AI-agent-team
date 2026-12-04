// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BOOKING_REF_PATTERN,
  LAST_PACKAGE_KEY,
  LAST_REF_KEY,
  PENDING_REF_KEY,
  STRIPE_CLIENT_REFERENCE_PATTERN,
  clearPendingBookingRef,
  defaultRefStore,
  getOrCreateBookingRef,
  isBookingRef,
  newBookingRef,
  readLastBooking,
  readLastBookingRef,
  rememberSubmittedBookingRef,
  type RefStore,
} from "../../src/lib/booking-ref";

function mapStore(): RefStore & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

const throwingStore: RefStore = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

const fixedBytes = (...b: number[]) => (bytes: Uint8Array) => {
  bytes.set(b);
  return bytes;
};

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("newBookingRef", () => {
  it("uses the session date and 4 unambiguous characters", () => {
    expect(newBookingRef("2026-12-21", fixedBytes(0, 1, 30, 31))).toBe("PB-20261221-AB89");
    // high bits are masked off: 32 + 8 = 40 -> index 8 = "J"
    expect(newBookingRef("2026-12-21", fixedBytes(40, 255, 64, 95))).toBe("PB-20261221-J9A9");
  });

  it("matches contract C-1 and Stripe's client_reference_id rule (Web Crypto)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const ref = newBookingRef("2027-01-02");
      expect(ref).toMatch(BOOKING_REF_PATTERN);
      expect(ref).toMatch(STRIPE_CLIENT_REFERENCE_PATTERN);
      expect(ref).toMatch(/^PB-20270102-[A-HJ-NP-Z2-9]{4}$/); // never 0, O, 1 or I
      seen.add(ref);
    }
    expect(seen.size).toBeGreaterThan(450); // 32^4 = 1,048,576 possibilities
  });

  it.each(["2026-02-30", "2026-13-01", "2026-1-01", "21/12/2026", "", "2026-12-21T10:00"])("rejects date %j", (d) => {
    expect(() => newBookingRef(d)).toThrow(RangeError);
  });

  it("refuses to run without Web Crypto (no Math.random fallback)", () => {
    vi.stubGlobal("crypto", undefined);
    expect(() => newBookingRef("2026-12-21")).toThrow(/Web Crypto/);
  });
});

describe("isBookingRef", () => {
  it.each(["PB-20261221-K7Q3", "PB-00000000-AAAA"])("accepts %s", (r) => expect(isBookingRef(r)).toBe(true));
  it.each(["pb-20261221-K7Q3", "PB-2026122-K7Q3", "PB-20261221-k7q3", "PB-20261221-K7Q", "PB-20261221-K7Q3\n", "Alex Example 12/21", "test@example.com", null, 42])(
    "rejects %j",
    (r) => expect(isBookingRef(r)).toBe(false),
  );
});

describe("getOrCreateBookingRef (reused on retry)", () => {
  it("returns the same ref on every retry for the same date", () => {
    const s = mapStore();
    const first = getOrCreateBookingRef("2026-12-21", s);
    expect(getOrCreateBookingRef("2026-12-21", s)).toBe(first);
    expect(getOrCreateBookingRef("2026-12-21", s)).toBe(first);
    expect(s.m.get(PENDING_REF_KEY)).toBe(first);
  });

  it("makes a new ref when the session date changed", () => {
    const s = mapStore();
    const a = getOrCreateBookingRef("2026-12-21", s, fixedBytes(0, 0, 0, 0));
    const b = getOrCreateBookingRef("2026-12-22", s, fixedBytes(1, 1, 1, 1));
    expect(a).toBe("PB-20261221-AAAA");
    expect(b).toBe("PB-20261222-BBBB");
    expect(s.m.get(PENDING_REF_KEY)).toBe(b);
  });

  it("replaces a tampered stored value", () => {
    const s = mapStore();
    s.m.set(PENDING_REF_KEY, "Alex Example");
    expect(getOrCreateBookingRef("2026-12-21", s, fixedBytes(2, 2, 2, 2))).toBe("PB-20261221-CCCC");
  });

  it("uses real sessionStorage by default", () => {
    const ref = getOrCreateBookingRef("2026-12-21");
    expect(sessionStorage.getItem(PENDING_REF_KEY)).toBe(ref);
    expect(getOrCreateBookingRef("2026-12-21")).toBe(ref);
    clearPendingBookingRef();
    expect(sessionStorage.getItem(PENDING_REF_KEY)).toBeNull();
  });

  it("still works when storage throws on every call", () => {
    const ref = getOrCreateBookingRef("2026-12-21", throwingStore);
    expect(isBookingRef(ref)).toBe(true);
    expect(() => clearPendingBookingRef(throwingStore)).not.toThrow();
    expect(readLastBookingRef(throwingStore)).toBeNull();
    expect(() => rememberSubmittedBookingRef(ref, throwingStore)).not.toThrow();
  });
});

describe("defaultRefStore", () => {
  it("falls back to memory when sessionStorage is missing", () => {
    vi.stubGlobal("sessionStorage", undefined);
    const store = defaultRefStore();
    const ref = getOrCreateBookingRef("2026-12-21", store);
    expect(getOrCreateBookingRef("2026-12-21", defaultRefStore())).toBe(ref); // same page, same memory
    clearPendingBookingRef(store);
  });

  it("falls back to memory when sessionStorage throws (private mode, sandbox)", () => {
    vi.stubGlobal("sessionStorage", throwingStore);
    const store = defaultRefStore();
    expect(store).not.toBe(throwingStore);
    store.setItem("k", "v");
    expect(store.getItem("k")).toBe("v");
    store.removeItem("k");
    expect(store.getItem("k")).toBeNull();
  });

  it("falls back to memory when reading sessionStorage itself throws", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    try {
      expect(() => defaultRefStore()).not.toThrow();
    } finally {
      // restore happy-dom's storage for later tests
      if (original) Object.defineProperty(globalThis, "sessionStorage", original);
    }
  });
});

describe("remember / read the submitted booking (deposit-received)", () => {
  it("stores only the ref and the package, no PII", () => {
    const s = mapStore();
    rememberSubmittedBookingRef("PB-20261221-K7Q3", s, { packageId: "engagement" });
    expect(Object.fromEntries(s.m)).toEqual({ [LAST_REF_KEY]: "PB-20261221-K7Q3", [LAST_PACKAGE_KEY]: "engagement" });
    expect(readLastBooking(s)).toEqual({ ref: "PB-20261221-K7Q3", packageId: "engagement" });
  });

  it("stores rush headshots as their own package id, with no suffix (PC-4)", () => {
    const s = mapStore();
    rememberSubmittedBookingRef("PB-20261221-K7Q3", s, { packageId: "headshots-rush" });
    expect(s.m.get(LAST_PACKAGE_KEY)).toBe("headshots-rush");
    expect(readLastBooking(s)).toEqual({ ref: "PB-20261221-K7Q3", packageId: "headshots-rush" });
  });

  it("never stores School Plays (a quote request never goes to Stripe): the key is cleared", () => {
    const s = mapStore();
    s.m.set(LAST_PACKAGE_KEY, "engagement");
    rememberSubmittedBookingRef("PB-20261221-K7Q3", s, { packageId: "school-play" as never });
    expect(s.m.has(LAST_PACKAGE_KEY)).toBe(false);
    expect(readLastBooking(s)).toEqual({ ref: "PB-20261221-K7Q3", packageId: null });
  });

  it("drops invalid details but keeps the ref", () => {
    const s = mapStore();
    s.m.set(LAST_PACKAGE_KEY, "engagement");
    rememberSubmittedBookingRef("PB-20261221-K7Q3", s, { packageId: "event" as never });
    expect(s.m.has(LAST_PACKAGE_KEY)).toBe(false);
    s.m.set(LAST_PACKAGE_KEY, "engagement");
    rememberSubmittedBookingRef("PB-20261221-K7Q3", s);
    expect(s.m.has(LAST_PACKAGE_KEY)).toBe(false);
    expect(readLastBooking(s)).toEqual({ ref: "PB-20261221-K7Q3", packageId: null });
  });

  it("refuses to store something that isn't a booking ref", () => {
    const s = mapStore();
    expect(() => rememberSubmittedBookingRef("test@example.com", s)).toThrow(RangeError);
    expect(s.m.size).toBe(0);
  });

  it("returns null when nothing (or junk) is stored: the page shows neutral wording", () => {
    const s = mapStore();
    expect(readLastBooking(s)).toBeNull();
    s.m.set(LAST_REF_KEY, "<script>");
    expect(readLastBooking(s)).toBeNull();
    expect(readLastBookingRef(s)).toBeNull();
  });

  it.each(["event:1", "event:3", "event", "family", "family:2", "mini", "portrait", "couples", "school-play", "engagement:2", "wedding", "toString", ""])(
    "ignores tampered or legacy package value %j (reads as packageId null)",
    (v) => {
      const s = mapStore();
      s.m.set(LAST_REF_KEY, "PB-20261221-K7Q3");
      s.m.set(LAST_PACKAGE_KEY, v);
      expect(readLastBooking(s)).toEqual({ ref: "PB-20261221-K7Q3", packageId: null });
    },
  );

  it("uses real sessionStorage by default", () => {
    rememberSubmittedBookingRef("PB-20261221-K7Q3", undefined, { packageId: "real-estate" });
    expect(readLastBookingRef()).toBe("PB-20261221-K7Q3");
    expect(readLastBooking()).toEqual({ ref: "PB-20261221-K7Q3", packageId: "real-estate" });
  });
});
