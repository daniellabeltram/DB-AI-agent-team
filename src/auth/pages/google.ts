// The "Continue with Google" block for /login and /signup: the button, then an "or" divider above the email form.
// DENY-LISTED (src/auth/**). Owner: supabase-auth-engineer (Jana); look and placement: Sable and Wren.
//
// Branding (Unverified: Google's branding page could not be read from this session; the rules below are from a search summary,
// knowledge/supabase-auth-engineer/docs/05-google-sign-in.md): label "Continue with Google", the standard multicolour G on a
// white background, light theme (fill #FFFFFF, stroke #747775, text #1F1F1F, tokens --google-*), pill shape, at least as
// prominent as the other option. No Google script, no Google host, no avatar or name: the G is drawn here as inline SVG.
// The click is a full-page navigation to Supabase's /authorize (oauth.ts), so the CSP needs no Google host.
import { h } from "../../components/dom";
import { isOnline, onConnectivityChange } from "../../components/connectivity";
import { AUTH_COPY } from "../copy";
import { getGoogleSignIn } from "../oauth";
import { appLink, guarded, type PageScope } from "./shared";

const SVG_NS = "http://www.w3.org/2000/svg";
// The four-colour G (Google's sign-in button artwork, 48 x 48 view box). Unverified against Google's downloadable asset.
const G_PATHS: ReadonlyArray<readonly [string, string]> = [
  ["#EA4335", "M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"],
  ["#4285F4", "M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"],
  ["#FBBC05", "M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"],
  ["#34A853", "M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"],
];

function googleMark(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("class", "google-btn__mark");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const [fill, d] of G_PATHS) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("fill", fill); // a presentation attribute, not a style: allowed by style-src 'self'
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

export interface GoogleBlock {
  /** The button and the divider, to place above the email form. */
  nodes: HTMLElement[];
  button: HTMLButtonElement;
}

/**
 * Builds the block and forgets any half-finished Google sign-in in this tab (someone who came back from Google's screen).
 * `onError` shows a page-level message (the form's general error), `consentFor` adds the sign-up consent line.
 */
export function googleBlock(
  scope: PageScope,
  opts: { next: string | null; onError(message: string): void; consent?: boolean },
): GoogleBlock {
  const google = getGoogleSignIn();
  google.abandon();

  const label = h("span", { class: "google-btn__label" }, AUTH_COPY.google.button);
  const button = h("button", { type: "button", class: "btn btn--block google-btn" }, label);
  button.prepend(googleMark());

  let online = isOnline();
  const sync = (): void => {
    if (button.getAttribute("aria-busy") === "true") return;
    button.disabled = !online;
  };
  sync();
  scope.onCleanup(
    onConnectivityChange((now) => {
      online = now;
      sync();
    }),
  );

  button.addEventListener(
    "click",
    guarded(button, async () => {
      if (!isOnline()) return;
      label.textContent = AUTH_COPY.google.working;
      const result = await google.start({ next: opts.next });
      if (scope.cancelled) return;
      if (!result.ok) {
        label.textContent = AUTH_COPY.google.button;
        opts.onError(AUTH_COPY.google.startFailed);
      }
      // On success the browser is already leaving for Google; the "Opening Google…" label stays until it does.
    }),
  );

  const nodes: HTMLElement[] = [button];
  if (opts.consent) {
    const line = h("p", { class: "text-footnote text-secondary" });
    const [before = "", after = ""] = AUTH_COPY.google.signUpConsent.split("{privacyLink}");
    line.append(before, appLink("/privacy", AUTH_COPY.signUp.privacyLink, ""));
    if (after !== "") line.append(after);
    nodes.push(line);
  }
  nodes.push(h("p", { class: "auth-divider" }, h("span", {}, AUTH_COPY.google.or)));
  return { nodes, button };
}
