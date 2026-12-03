// /account: "Hello, {name}", the signed-in email, "Book a session", Sign out, the mailto deletion request and a privacy
// link (AX, AO). DENY-LISTED (src/auth/**). Shows no role, id, avatar or provider, and no link to the studio area (AX-2).
// The name is the client's own profile name (getProfile), inserted as text inside <bdi>, never HTML. Without one, the h1 is
// "Hello" and a card invites the client to add it on /account/profile. If the profile can't be read (offline, Supabase
// down, migration not applied yet), the page still works: "Hello", no card, and the "Edit your profile" link.
import { h } from "../../components/dom";
import { setSignedInName } from "../../components/greeting";
import { getAuthApi } from "../api";
import { AUTH_COPY, DELETION_DAYS, PRIVACY_EMAIL } from "../copy";
import { appLink, bookLink, fill, guarded, heading, messageFor, setFlash, statusLine, takeFlash, type PageScope } from "./shared";

export const PROFILE_PATH = "/account/profile";

/** "Hello, {name}" with the name as a text node inside <bdi> (a right-to-left name can't reorder the words around it). */
function greeting(name: string | null): HTMLHeadingElement {
  if (name === null) return heading(AUTH_COPY.account.greetingNoName);
  const [before = "", after = ""] = AUTH_COPY.account.greeting.split("{name}");
  return h("h1", { tabindex: "-1" }, before, h("bdi", {}, name), after);
}

export async function mountAccount(scope: PageScope): Promise<void> {
  const api = getAuthApi();
  const user = await api.currentUser();
  if (scope.cancelled) return;
  // No memory session (a cold load, a reload, or a session that ended): sign in again, then come back here (AX-3).
  if (!user) {
    setSignedInName(null);
    scope.env.navigate(`/login?next=${encodeURIComponent("/account")}`, { replace: true });
    return;
  }
  const profile = await api.getProfile();
  if (scope.cancelled) return;
  const name = profile.ok ? profile.displayName : null;
  // The invitation shows only when we KNOW there is no name; a failed read shows the plain link instead.
  const prompt =
    profile.ok && name === null
      ? h(
          "section",
          { class: "card stack stack--tight", "aria-labelledby": "account-name-prompt-title" },
          h("h2", { id: "account-name-prompt-title" }, AUTH_COPY.account.namePromptTitle),
          h("p", {}, AUTH_COPY.account.namePrompt),
          appLink(PROFILE_PATH, AUTH_COPY.account.namePromptLink, "btn btn--secondary btn--block"),
        )
      : null;
  const profileLink = prompt ? null : appLink(PROFILE_PATH, AUTH_COPY.account.profileLink);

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
    greeting(name),
    statusLine(takeFlash()),
    prompt,
    h("p", {}, fill(AUTH_COPY.account.signedInAs, { email: user.email })),
    h("p", { class: "text-secondary" }, AUTH_COPY.account.bookingNote),
    h("p", { class: "text-secondary" }, AUTH_COPY.account.reloadNote),
    bookLink(true),
    profileLink,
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
