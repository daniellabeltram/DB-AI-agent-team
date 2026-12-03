// /auth/callback: where Supabase sends the browser back after Google, with ?code= (or ?error=).
// DENY-LISTED (src/auth/**). Owner: supabase-auth-engineer (Jana).
//
// Three outcomes, never a blank page: success (go to a same-origin next or /account, replacing this entry in history),
// a missing or old verifier or a refused exchange, and a cancelled or errored return. The query was already taken out of the
// address bar by the loader (src/pages/auth.ts) and mountAuthPage; this page strips it again, plus any fragment, before it
// does anything else. The stored verifier is deleted by finish() before the exchange, whatever happens next.
import { h } from "../../components/dom";
import { getAuthApi } from "../api";
import { AUTH_COPY } from "../copy";
import { getGoogleSignIn, type FinishCode } from "../oauth";
import { appLink, bookLink, heading, messageFor, type PageScope } from "./shared";

export interface CallbackParams {
  query: URLSearchParams;
  /** location.hash as it was when the page mounted (before it was cleared). */
  fragment: string;
}

function failureText(code: FinishCode): string {
  switch (code) {
    case "cancelled":
      return AUTH_COPY.google.cancelled;
    case "expired":
      return AUTH_COPY.google.expired;
    case "signups_closed":
      return messageFor("signups_closed");
    case "rate_limited":
      return messageFor("rate_limited");
    case "unavailable":
      return messageFor("unavailable");
    case "failed":
      return AUTH_COPY.google.failed;
  }
}

export async function mountCallback(scope: PageScope, params: CallbackParams): Promise<void> {
  if (location.search !== "" || location.hash !== "") history.replaceState(history.state, "", location.pathname);

  const working = h("p", { role: "status" }, AUTH_COPY.google.callbackWorking);
  scope.show(h("div", { class: "stack" }, heading(AUTH_COPY.google.callbackTitle), working), AUTH_COPY.google.callbackTitle);

  const result = await getGoogleSignIn().finish({ query: params.query, fragment: params.fragment });
  if (scope.cancelled) return;
  if (result.ok) {
    // /account reads the profile itself; for any other page, read it here so the header can greet.
    if (!/^\/account(?:[/?#]|$)/.test(result.next)) void getAuthApi().getProfile();
    scope.env.navigate(result.next, { replace: true });
    return;
  }

  const alert = h("div", { class: "error-summary stack stack--tight", role: "alert" }, h("p", {}, failureText(result.code)));
  const screen = h(
    "div",
    { class: "stack" },
    heading(AUTH_COPY.google.failedTitle),
    alert,
    appLink("/login", AUTH_COPY.common.tryAgain, "btn btn--primary btn--block"),
    bookLink(false),
  );
  scope.show(screen, AUTH_COPY.google.failedTitle);
}
