// C-8 parser for the reply fragment. Pure and unit-testable: no DOM, no network, no storage. Imports only ./config.
// Everything in the fragment is attacker-controlled (anyone can POST any form value), so this is a strict
// allow-list: any failure gives one generic result and the caller never echoes the value (R1-6, R1-8, R1-9).

import { OWN_ADDRESSES, OWN_DOMAINS, REPLY_HASH_MAX, REPLY_VERSION } from "./config";

export type ReplyAction = "accept" | "decline";

export interface ParsedReply {
  readonly action: ReplyAction;
  readonly ref: string;
  /** Lower-cased domain, validated as raw ASCII. */
  readonly email: string;
  /** NFC, allow-listed. Used only in the greeting. */
  readonly name: string;
}

/** "none": no fragment (reload, bookmark). "invalid": anything else that failed. */
export type ParseResult =
  | { readonly ok: true; readonly reply: ParsedReply }
  | { readonly ok: false; readonly reason: "none" | "invalid" };

const INVALID = { ok: false, reason: "invalid" } as const;
const NONE = { ok: false, reason: "none" } as const;

/** A copy of BOOKING_REF_PATTERN (src/lib/booking-ref.ts); tests/unit asserts they are equal. */
export const REF_PATTERN = /^PB-\d{8}-[A-Z0-9]{4}$/;
const KEYS = ["v", "a", "r", "e", "n"] as const;

const LOCAL_PART = /^[A-Za-z0-9._+-]{1,64}$/;
const DOMAIN = /^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
const ASCII_PRINTABLE = /^[\x21-\x7e]+$/;

/** True for "PB-20261221-K7Q3" with a real calendar date in the middle. */
export function isValidRef(ref: string): boolean {
  if (!REF_PATTERN.test(ref)) return false;
  const y = Number(ref.slice(3, 7));
  const m = Number(ref.slice(7, 9));
  const d = Number(ref.slice(9, 11));
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** The session date inside a valid ref, "2026-12-21" (digits only, so safe to format). */
export function refDate(ref: string): string | null {
  return isValidRef(ref) ? `${ref.slice(3, 7)}-${ref.slice(7, 9)}-${ref.slice(9, 11)}` : null;
}

/** Gmail ignores dots and "+tag" in the local part. Used only to compare against the owner's address. */
function canonicalAddress(email: string): string {
  const at = email.lastIndexOf("@");
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    return `${local.split("+")[0]!.replace(/\./g, "")}@gmail.com`;
  }
  return `${local}@${domain}`;
}

/** Raw ASCII check, no normalization first (a fullwidth @ must fail, not fold into "@"). Returns the address or null. */
export function validateEmail(raw: string): string | null {
  if (raw.length === 0 || raw.length > 254) return null;
  if (!ASCII_PRINTABLE.test(raw)) return null;
  const parts = raw.split("@");
  if (parts.length !== 2) return null;
  const [local, domain] = parts as [string, string];
  if (!LOCAL_PART.test(local)) return null;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (!DOMAIN.test(domain)) return null;
  const lowerDomain = domain.toLowerCase();
  if (lowerDomain.split(".").some((label) => label.startsWith("xn--"))) return null;
  const email = `${local}@${lowerDomain}`;
  if (isOwnAddress(email)) return null;
  return email;
}

/** R1-9: our own and the owner's addresses are never a recipient. */
export function isOwnAddress(email: string): boolean {
  const lower = email.toLowerCase();
  const canonical = canonicalAddress(lower);
  if (OWN_ADDRESSES.some((a) => a.toLowerCase() === lower || canonicalAddress(a.toLowerCase()) === canonical)) return true;
  const domain = lower.slice(lower.lastIndexOf("@") + 1);
  return OWN_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

const NAME_FORBIDDEN_CATEGORY = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}]/u;
const NAME_WHITESPACE_OTHER = /[^\S ]/u; // any whitespace except U+0020
const NAME_FORBIDDEN_CHARS = /[\d@:/<>\\]/u;
const NAME_COMBINING_RUN = /\p{M}{3,}/u;
const NAME_SHAPE = /^[\p{L}\p{M}][\p{L}\p{M} '’.-]*$/u;

/** Returns the NFC name or null. */
export function validateName(raw: string): string | null {
  if (raw.length === 0 || raw.length > 400) return null; // cheap bound before normalizing
  const name = raw.normalize("NFC");
  if (name.length < 1 || name.length > 100) return null;
  if (NAME_FORBIDDEN_CATEGORY.test(name)) return null;
  if (NAME_WHITESPACE_OTHER.test(name)) return null;
  if (name.includes("  ")) return null;
  if (NAME_FORBIDDEN_CHARS.test(name)) return null;
  if (NAME_COMBINING_RUN.test(name)) return null;
  if (!NAME_SHAPE.test(name)) return null;
  return name;
}

/** `hash` is `location.hash` (with the leading "#"), or any string for tests. */
export function parseReplyHash(hash: string): ParseResult {
  if (hash === "" || hash === "#") return NONE;
  if (hash.length > REPLY_HASH_MAX || hash[0] !== "#") return INVALID;

  const params = new URLSearchParams(hash.slice(1));
  const seen = [...params.keys()];
  if (seen.length !== KEYS.length) return INVALID;
  for (const k of KEYS) if (params.getAll(k).length !== 1) return INVALID;
  if (new Set(seen).size !== KEYS.length) return INVALID;

  const v = params.get("v");
  const a = params.get("a");
  const r = params.get("r");
  const e = params.get("e");
  const n = params.get("n");
  if (v !== REPLY_VERSION) return INVALID;
  if (a !== "accept" && a !== "decline") return INVALID;
  if (r === null || !isValidRef(r)) return INVALID;
  if (e === null) return INVALID;
  const email = validateEmail(e);
  if (email === null) return INVALID;
  if (n === null) return INVALID;
  const name = validateName(n);
  if (name === null) return INVALID;
  return { ok: true, reply: { action: a, ref: r, email, name } };
}
