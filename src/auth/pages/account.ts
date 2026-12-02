// /account: the signed-in email, "Book a session", Sign out, the mailto deletion request and a privacy link (AX, AO).
// DENY-LISTED (src/auth/**). Shows no role, id, avatar or provider, and no link to the studio area (AX-2).
import { h } from "../../components/dom";
import { getAuthApi } from "../api";
import { AUTH_COPY, DELETION_DAYS, PRIVACY_EMAIL } from "../copy";
import { appLink, bookLink, fill, guarded, heading, messageFor, setFlash, statusLine, takeFlash, type PageScope } from "./shared";

export async function mountAccount(scope: PageScope): Promise<void> {
  const api = getAuthApi();
  const user = await api.currentUser();
  if (scope.cancelled) return;
  // No memory session (a cold load, a reload, or a session that ended): sign in again, then come back here (AX-3).
  if (!user) {
    scope.env.navigate(`/login?next=${encodeURIComponent("/account")}`, { replace: true });
    return;
  }

  const alertHost = h("div", {});
  const signOut = h("button", { type: "button", class: "btn btn--secondary btn--block" }, AUTH_COPY.account.signOut);
  signOut.addEventListener(
    "click",
    guarded(signOut, async () => {
      const result = await api.signOut();
      if (scope.cancelled) return;
      if (!result.ok) {
        alertHost.replaceChildren(h("p", { class: "error-summary", role: "alert", tabindex: "-1" }, messageFor(result.code)));
        return;
      }
      setFlash(AUTH_COPY.account.signedOut);
      scope.env.navigate("/login");
    }),
  );

  // The mailto link carries a URL-encoded subject and no body: the client's own mail app adds the From address.
  const mailto = `mailto:${PRIVACY_EMAIL}?subject=${encodeURIComponent(AUTH_COPY.account.deleteMailtoSubject)}`;
  const deleteLink = h("a", { class: "btn btn--secondary btn--block", href: mailto }, AUTH_COPY.account.deleteButton);

  // Going Back to a signed-in page after sign-out must not show it (AO-4).
  const onPageShow = (e: PageTransitionEvent): void => {
    if (!e.persisted) return;
    void api.currentUser().then((u) => {
      if (!u && !scope.cancelled) scope.env.navigate("/login", { replace: true });
    });
  };
  window.addEventListener("pageshow", onPageShow);
  scope.onCleanup(() => window.removeEventListener("pageshow", onPageShow));

  const screen = h(
    "div",
    { class: "stack" },
    heading(AUTH_COPY.account.title),
    statusLine(takeFlash()),
    h("p", {}, fill(AUTH_COPY.account.signedInAs, { email: user.email })),
    h("p", { class: "text-secondary" }, AUTH_COPY.account.bookingNote),
    h("p", { class: "text-secondary" }, AUTH_COPY.account.reloadNote),
    bookLink(true),
    signOut,
    alertHost,
    appLink("/privacy", AUTH_COPY.account.privacyLink),
    h(
      "section",
      { class: "stack", "aria-labelledby": "account-delete-title" },
      h("h2", { id: "account-delete-title" }, AUTH_COPY.account.deleteHeading),
      h("p", {}, fill(AUTH_COPY.account.deleteInfo, { privacyEmail: PRIVACY_EMAIL, deletionDays: DELETION_DAYS })),
      deleteLink,
      h("p", { class: "text-secondary" }, AUTH_COPY.account.deleteBookings),
    ),
  );
  scope.show(screen, AUTH_COPY.account.title);
}
