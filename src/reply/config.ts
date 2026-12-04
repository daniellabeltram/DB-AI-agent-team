// Reply entry (D-010 Part 1) constants. Deny-listed with the rest of src/reply/** (R1-12): a console
// proposal can't change where reply links point or who the page refuses to write to.
// This file imports nothing (closure isolation).

/** The one origin every reply link is built on. Never location.origin (R1-4). */
export const MAIN_ORIGIN = "https://photobooking-beltram.netlify.app";

/** Path of the isolated reply page. */
export const REPLY_PATH = "/reply";

/** `<MAIN_ORIGIN>/reply#`: every valid link starts with exactly this. */
export const REPLY_LINK_PREFIX = `${MAIN_ORIGIN}${REPLY_PATH}#`;

/** Longest allowed link (the booking field limit) and longest allowed fragment, `#` included (R1-4, R1-6). */
export const REPLY_LINK_MAX = 600;
export const REPLY_HASH_MAX = 600;

/** Fragment format version (C-8). */
export const REPLY_VERSION = "1";

/**
 * The owner's own business address(es), lower case. The page refuses them as a recipient (R1-9).
 * Gmail ignores dots and "+tag" in the local part, so the check compares the canonical form for
 * gmail.com and googlemail.com (see `canonicalAddress` in parse.ts).
 */
export const OWN_ADDRESSES: readonly string[] = ["daniellabeltramphotography@gmail.com"];

/**
 * Domains the page never writes to: our host and the platforms we use (R1-9). A domain matches when the address's
 * domain equals it or ends with ".<domain>". The owner's mail domain (gmail.com) is NOT here: it is shared with
 * clients, so only her exact address is refused. Add her own domain here if she gets a custom one.
 */
export const OWN_DOMAINS: readonly string[] = [
  "photobooking-beltram.netlify.app",
  "netlify.app",
  "netlify.com",
  "stripe.com",
];
