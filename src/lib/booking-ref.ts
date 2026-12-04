// Booking reference: "PB-<session date YYYYMMDD>-<4 random chars>", e.g. PB-20261221-K7Q3.
// Owner: payments-stripe-expert (Penny). Contract C-1: ^PB-\d{8}-[A-Z0-9]{4}$, and it must also pass
// Stripe's client_reference_id rule ^[A-Za-z0-9_-]{1,200}$ (invalid values are silently dropped).
//
// - It never contains personal data: only the session date and random characters.
// - Random characters come from Web Crypto (globalThis.crypto), so this file runs in browsers and Node.
// - The ref is created once per booking attempt and kept in sessionStorage, so a retried submit (network
//   error, double tap, Back from Stripe) reuses it. Daniella then sees one reference, not several.
// - sessionStorage is optional: private modes, sandboxed frames and Node have none or throw on access.
//   We then fall back to memory for the life of the page.

import { isPricedPackageId, type PricedPackageId } from "./pricing";

/** Contract C-1 format. */
export const BOOKING_REF_PATTERN = /^PB-\d{8}-[A-Z0-9]{4}$/;
/** Stripe client_reference_id rule (docs.stripe.com/payment-links/url-parameters). */
export const STRIPE_CLIENT_REFERENCE_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

/** 32 characters with no 0/O or 1/I, so a ref is easy to read aloud. 256 % 32 === 0, so no modulo bias. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RANDOM_LENGTH = 4;

/** sessionStorage keys. Values are booking refs only, never PII. */
export const PENDING_REF_KEY = "pendingBookingRef";
/** Read by /booking/deposit-received (see knowledge/frontend-engineer). */
export const LAST_REF_KEY = "lastBookingRef";
/**
 * A priced package id such as "engagement" (PC-4: no ":" suffix). Lets deposit-received show the balance
 * without any PII. School Plays is never stored: a quote request never goes to Stripe. Legacy values from
 * the old price list ("family", "event:3") read back as packageId null.
 */
export const LAST_PACKAGE_KEY = "lastBookingPackage";

/** The subset of the Web Storage API we use. Declared here so the Node tsconfig (no DOM lib) compiles. */
export interface RefStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function isBookingRef(value: unknown): value is string {
  return (
    typeof value === "string" &&
    BOOKING_REF_PATTERN.test(value) &&
    STRIPE_CLIENT_REFERENCE_PATTERN.test(value)
  );
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-12-21" -> "20261221". Throws unless it's a real calendar date. */
function compactDate(isoDate: string): string {
  const m = ISO_DATE.exec(isoDate);
  if (!m) throw new RangeError("Session date must be YYYY-MM-DD");
  const [, y, mo, d] = m as unknown as [string, string, string, string];
  const t = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (t.getUTCFullYear() !== Number(y) || t.getUTCMonth() !== Number(mo) - 1 || t.getUTCDate() !== Number(d)) {
    throw new RangeError("Session date must be a real date");
  }
  return `${y}${mo}${d}`;
}

type RandomFill = (bytes: Uint8Array) => Uint8Array;

function defaultRandomFill(bytes: Uint8Array): Uint8Array {
  const c = (globalThis as { crypto?: { getRandomValues?: RandomFill } }).crypto;
  if (!c || typeof c.getRandomValues !== "function") {
    // Never fall back to Math.random for something we use as an identifier.
    throw new Error("Web Crypto is not available");
  }
  return c.getRandomValues(bytes);
}

/** A new reference for a session on `sessionDate` (YYYY-MM-DD). `randomFill` is for tests only. */
export function newBookingRef(sessionDate: string, randomFill: RandomFill = defaultRandomFill): string {
  const day = compactDate(sessionDate);
  const bytes = randomFill(new Uint8Array(RANDOM_LENGTH));
  let suffix = "";
  for (const b of bytes) suffix += ALPHABET.charAt(b & 31);
  return `PB-${day}-${suffix}`;
}

// In-memory fallback when sessionStorage is missing or throws (shared for the life of the page).
const memory = new Map<string, string>();
const memoryStore: RefStore = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

/** sessionStorage when it works, otherwise the in-memory fallback. Never throws. */
export function defaultRefStore(): RefStore {
  try {
    const s = (globalThis as { sessionStorage?: RefStore }).sessionStorage;
    if (!s) return memoryStore;
    const probe = "__pb_probe__";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return memoryStore;
  }
}

function safeGet(store: RefStore, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(store: RefStore, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // Storage full or blocked: the ref still works for this submit, it just won't survive a reload.
  }
}

function safeRemove(store: RefStore, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // Nothing to do.
  }
}

/**
 * The reference for the booking being submitted. Reuses the stored one when it is valid and is for the
 * same session date, otherwise makes a new one and stores it. Call it right before the Netlify Forms
 * submit, and again on every retry.
 */
export function getOrCreateBookingRef(
  sessionDate: string,
  store: RefStore = defaultRefStore(),
  randomFill?: RandomFill,
): string {
  const day = compactDate(sessionDate);
  const existing = safeGet(store, PENDING_REF_KEY);
  if (isBookingRef(existing) && existing.slice(3, 11) === day) return existing;
  const ref = newBookingRef(sessionDate, randomFill);
  safeSet(store, PENDING_REF_KEY, ref);
  return ref;
}

/** What the deposit-received page may show: the ref and the package (no PII). */
export interface SubmittedBooking {
  readonly ref: string;
  /** A priced package id, or null when nothing valid is stored (including legacy values). */
  readonly packageId: PricedPackageId | null;
}

/**
 * Call after Netlify Forms answered 2xx and before redirecting to Stripe. The deposit-received page
 * reads these values. The pending ref is kept, so Back from Stripe and Pay again reuse the same ref.
 * Only the ref and a priced package id are stored: never a name, email or amount typed by the client.
 * Never call this for School Plays (a quote request does not go to Stripe); a non-priced id clears the key.
 */
export function rememberSubmittedBookingRef(
  ref: string,
  store: RefStore = defaultRefStore(),
  details?: { readonly packageId: PricedPackageId },
): void {
  if (!isBookingRef(ref)) throw new RangeError("Not a booking reference");
  safeSet(store, LAST_REF_KEY, ref);
  if (details && isPricedPackageId(details.packageId)) {
    safeSet(store, LAST_PACKAGE_KEY, details.packageId);
  } else {
    safeRemove(store, LAST_PACKAGE_KEY);
  }
}

/** The ref to show on /booking/deposit-received, or null (a visitor can open that URL directly). */
export function readLastBookingRef(store: RefStore = defaultRefStore()): string | null {
  const v = safeGet(store, LAST_REF_KEY);
  return isBookingRef(v) ? v : null;
}

/**
 * Everything this browser stored at submit time, or null when nothing valid is stored. This is NOT proof
 * of payment (there is no webhook in v1): it only says this tab submitted a request and left for Stripe.
 * Compute the balance with quote(packageId) from src/lib/pricing.ts when packageId is not null.
 */
export function readLastBooking(store: RefStore = defaultRefStore()): SubmittedBooking | null {
  const ref = readLastBookingRef(store);
  if (!ref) return null;
  const raw = safeGet(store, LAST_PACKAGE_KEY);
  return { ref, packageId: isPricedPackageId(raw) ? raw : null };
}

/** Start a new booking: forget the pending ref (call when the wizard is reset, or on deposit-received). */
export function clearPendingBookingRef(store: RefStore = defaultRefStore()): void {
  safeRemove(store, PENDING_REF_KEY);
}
