// C-8: builds the reply link (fragment format v1). Pure: no DOM, no env. Imports only ./config.
// Used by the wizard (wireValues, booking-schema `mismatch`) and, later, the console.
// The fragment never reaches a server. It carries the action, ref, email and name only (R1-5).

import { MAIN_ORIGIN, REPLY_LINK_MAX, REPLY_PATH, REPLY_VERSION } from "./config";

export type ReplyAction = "accept" | "decline";

export interface ReplyLinkData {
  readonly ref: string;
  readonly email: string;
  readonly name: string;
}

function link(action: ReplyAction, ref: string, email: string, name: string): string {
  // URLSearchParams encodes + & = # % and spaces (R1-4). Never string concatenation of values.
  const params = new URLSearchParams();
  params.set("v", REPLY_VERSION);
  params.set("a", action);
  params.set("r", ref);
  params.set("e", email);
  params.set("n", name);
  return `${MAIN_ORIGIN}${REPLY_PATH}#${params.toString()}`;
}

/**
 * `https://<main-host>/reply#v=1&a=<action>&r=<ref>&e=<email>&n=<name>`, at most 600 characters.
 * It never throws and never fails a booking: if the link would be too long it drops the name, then the email.
 * The page then shows its generic "reply from your mail app" state (the page re-validates everything).
 */
export function buildReplyLink(action: ReplyAction, data: ReplyLinkData): string {
  const ref = data.ref.trim();
  const email = data.email.trim();
  const name = data.name.trim();
  for (const candidate of [link(action, ref, email, name), link(action, ref, email, ""), link(action, ref, "", "")]) {
    if (candidate.length <= REPLY_LINK_MAX) return candidate;
  }
  return link(action, "", "", "");
}
