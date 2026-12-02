// /auth/confirm: the email link lands here. Nothing is consumed on load: verify runs only when the button is tapped (AC-10).
// DENY-LISTED (src/auth/**).
import { h } from "../../components/dom";
import { getAuthApi } from "../api";
import { AUTH_COPY } from "../copy";
import { appLink, bookLink, createAuthForm, heading, messageFor, setFlash, type PageScope } from "./shared";

/** The link's own values, read once by index.ts before the query is stripped. */
export interface LinkParams {
  tokenHash: string | null;
  type: string | null;
}

export function mountConfirm(scope: PageScope, link: LinkParams): void {
  if (!link.tokenHash || link.type !== "email") return showExpired(scope);
  const tokenHash = link.tokenHash;
  const api = getAuthApi();

  const form = createAuthForm(scope, {
    submitLabel: AUTH_COPY.confirm.button,
    fields: [],
    async onSubmit() {
      form.clearErrors();
      form.setBusy(true, AUTH_COPY.confirm.working);
      const result = await api.verifyEmailLink(tokenHash, "email");
      if (scope.cancelled) return;
      form.setBusy(false);
      if (result.ok) {
        setFlash(AUTH_COPY.confirm.done);
        return scope.env.navigate("/account", { replace: true });
      }
      if (result.code === "link_invalid") return showExpired(scope);
      // Rate limit or outage: the link was not used up, so the same button can try again.
      form.generalError(messageFor(result.code), [], { booking: result.code === "unavailable" });
    },
  });
  scope.show(h("div", { class: "stack" }, heading(AUTH_COPY.confirm.title), h("p", {}, AUTH_COPY.confirm.intro), form.form), AUTH_COPY.confirm.title);
}

/** Expired, used or missing link. No technical detail, and a way out (AP-5). */
export function showExpired(scope: PageScope): void {
  scope.show(
    h(
      "div",
      { class: "stack" },
      heading(AUTH_COPY.confirm.linkExpiredTitle),
      h("p", {}, AUTH_COPY.confirm.linkExpired),
      appLink("/login", AUTH_COPY.common.backToLogin, "btn btn--primary btn--block"),
      bookLink(false),
    ),
    AUTH_COPY.confirm.linkExpiredTitle,
  );
}
