// /signup: email and new password (AS). The same "check your email" screen for every address.
// DENY-LISTED (src/auth/**).
import { append, h } from "../../components/dom";
import { getAuthApi } from "../api";
import { AUTH_COPY, PASSWORD_MIN_LENGTH } from "../copy";
import { googleBlock } from "./google";
import {
  appLink, bookLink, createAuthForm, emailField, emailProblem, fill, guarded, heading, messageFor, newPasswordProblem, passwordField,
  safeNext, startResendCooldown, type PageScope, type SummaryItem,
} from "./shared";

export async function mountSignup(scope: PageScope): Promise<void> {
  const api = getAuthApi();
  const next = safeNext(scope.env.query.get("next"), scope.env.origin);

  // Signed in in this tab: no form flash (AS-14).
  if (await api.currentUser()) {
    if (!scope.cancelled) scope.env.navigate("/account", { replace: true });
    return;
  }
  if (scope.cancelled) return;

  const email = emailField("email");
  const password = passwordField({
    autocomplete: "new-password",
    label: AUTH_COPY.common.passwordLabel,
    hint: fill(AUTH_COPY.signUp.passwordHint, { minLength: PASSWORD_MIN_LENGTH }),
  });

  const form = createAuthForm(scope, {
    submitLabel: AUTH_COPY.signUp.submit,
    fields: [email, password],
    async onSubmit() {
      const problems: SummaryItem[] = [];
      const emailMsg = emailProblem(email.input.value);
      if (emailMsg) problems.push({ field: email, message: emailMsg });
      const pwMsg = newPasswordProblem(password.input.value);
      if (pwMsg) problems.push({ field: password, message: pwMsg });
      if (problems.length > 0) return form.fieldErrors(problems);

      form.clearErrors();
      form.setBusy(true, AUTH_COPY.signUp.working);
      const result = await api.signUp(email.input.value, password.input.value);
      if (scope.cancelled) return;
      form.setBusy(false);
      if (result.ok) return showCheckEmail(email.input.value.trim());
      if (result.code === "invalid_email") return form.fieldErrors([{ field: email, message: messageFor(result.code) }]);
      if (result.code === "password_too_short" || result.code === "password_rejected") {
        return form.fieldErrors([{ field: password, message: messageFor(result.code) }]);
      }
      if (result.code === "signups_closed") return form.generalError(messageFor(result.code), [bookLink(false)]);
      form.generalError(messageFor(result.code), [], { booking: result.code === "unavailable" });
    },
  });

  const carry = next ? `?next=${encodeURIComponent(next)}` : "";
  const consent = h("p", { class: "text-footnote text-secondary" });
  const [before = "", after = ""] = AUTH_COPY.signUp.consent.split("{privacyLink}");
  append(consent, before, appLink("/privacy", AUTH_COPY.signUp.privacyLink, ""), after === "" ? null : after);
  form.submit.insertAdjacentElement("afterend", consent);

  // Continue with Google sits above the email form, with its own consent line and an "or" divider.
  const google = googleBlock(scope, { next, consent: true, onError: (message) => form.generalError(message) });

  const showForm = (): void => {
    const screen = h(
      "div",
      { class: "stack" },
      heading(AUTH_COPY.signUp.title),
      h("p", { class: "text-secondary" }, AUTH_COPY.signUp.intro),
      ...google.nodes,
      form.form,
      appLink(`/login${carry}`, AUTH_COPY.signUp.haveAccount),
    );
    scope.show(screen, AUTH_COPY.signUp.title);
  };

  // Check your email: the same screen whether or not the address already has an account (AS-5).
  const showCheckEmail = (address: string): void => {
    const resend = h("button", { type: "button", class: "btn btn--secondary" }, AUTH_COPY.checkEmail.resend);
    const status = h("p", { role: "status" });
    resend.addEventListener(
      "click",
      guarded(resend, async () => {
        status.textContent = "";
        const result = await api.resendConfirmation(address);
        if (scope.cancelled) return;
        if (!result.ok && result.code === "rate_limited") {
          startResendCooldown(scope, resend, (m) => (status.textContent = m));
          return;
        }
        status.textContent = result.ok ? AUTH_COPY.checkEmail.resent : messageFor(result.code);
      }),
    );
    const change = appLink("/signup", AUTH_COPY.checkEmail.change);
    change.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation(); // the router's delegated handler would re-render the page and lose the typed email
      showForm();
    });
    const screen = h(
      "div",
      { class: "stack" },
      heading(AUTH_COPY.checkEmail.title),
      h("p", {}, fill(AUTH_COPY.checkEmail.body, { email: address })),
      h("p", {}, AUTH_COPY.checkEmail.noEmail),
      h("p", { class: "stack stack--tight" }, appLink("/login", AUTH_COPY.nav.login), appLink("/auth/reset-password", AUTH_COPY.reset.title)),
      h("p", { class: "text-secondary" }, AUTH_COPY.checkEmail.tabNote),
      resend,
      status,
      change,
    );
    scope.show(screen, AUTH_COPY.checkEmail.title);
  };

  showForm();
}
