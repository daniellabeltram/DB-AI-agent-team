// /login: email, password, "Forgot your password?", "Create account" (AL, AG).
// DENY-LISTED (src/auth/**). Success goes to /account or a same-origin `next`, never anywhere else (PL-6).
import { append, h } from "../../components/dom";
import { getAuthApi } from "../api";
import { AUTH_COPY } from "../copy";
import { googleBlock } from "./google";
import {
  appLink, bookLink, createAuthForm, emailField, emailProblem, guarded, heading, messageFor, passwordField, safeNext, startResendCooldown,
  statusLine, takeFlash, type PageScope, type SummaryItem,
} from "./shared";

export async function mountLogin(scope: PageScope): Promise<void> {
  const api = getAuthApi();
  const next = safeNext(scope.env.query.get("next"), scope.env.origin);
  const target = next ?? "/account";

  // A user already signed in in this tab goes straight on, with no form flash (AL-7).
  if (await api.currentUser()) {
    if (!scope.cancelled) scope.env.navigate(target, { replace: true });
    return;
  }
  if (scope.cancelled) return;

  const carry = next ? `?next=${encodeURIComponent(next)}` : "";
  const email = emailField("username");
  const password = passwordField({ autocomplete: "current-password", label: AUTH_COPY.common.passwordLabel });

  const resend = h("button", { type: "button", class: "btn btn--secondary" }, AUTH_COPY.login.resendConfirm);
  const forgot = appLink("/auth/reset-password", AUTH_COPY.login.forgot);

  const form = createAuthForm(scope, {
    submitLabel: AUTH_COPY.login.submit,
    fields: [email, password],
    async onSubmit() {
      const problems: SummaryItem[] = [];
      const emailMsg = emailProblem(email.input.value);
      if (emailMsg) problems.push({ field: email, message: emailMsg });
      if (password.input.value === "") problems.push({ field: password, message: AUTH_COPY.errors.passwordRequired });
      if (problems.length > 0) return form.fieldErrors(problems);

      form.clearErrors();
      form.setBusy(true, AUTH_COPY.login.working);
      const result = await api.signIn(email.input.value, password.input.value);
      if (scope.cancelled) return;
      form.setBusy(false);
      if (result.ok) {
        // /account reads the profile itself; for any other page, read it here so the header can greet.
        if (!/^\/account(?:[/?#]|$)/.test(target)) void api.getProfile();
        return scope.env.navigate(target);
      }
      if (result.code === "bad_credentials" || result.code === "email_not_confirmed") {
        // The email stays filled in. Reset and resend are offered next to the message (AL-3).
        return form.generalError(messageFor(result.code), [appLink("/auth/reset-password", AUTH_COPY.reset.title), resend]);
      }
      form.generalError(messageFor(result.code), [], { booking: result.code === "unavailable" });
    },
  });

  resend.addEventListener(
    "click",
    guarded(resend, async () => {
      const problem = emailProblem(email.input.value);
      if (problem) return form.fieldErrors([{ field: email, message: problem }]);
      const result = await api.resendConfirmation(email.input.value);
      if (scope.cancelled) return;
      if (result.ok) form.say(AUTH_COPY.checkEmail.resent);
      else if (result.code === "rate_limited") startResendCooldown(scope, resend, form.say);
      else form.generalError(messageFor(result.code), [], { booking: result.code === "unavailable" });
    }),
  );

  // Continue with Google sits above the email form, with an "or" divider (it also forgets a half-finished Google sign-in).
  const google = googleBlock(scope, { next, consent: true, onError: (message) => form.generalError(message) });
  const screen = h(
    "div",
    { class: "stack" },
    heading(AUTH_COPY.login.title),
    statusLine(takeFlash()),
    h("p", { class: "text-secondary" }, AUTH_COPY.login.bookingNote),
    ...google.nodes,
    form.form,
  );
  // DOM order = visual order: Show password sits with the field, then "Forgot", then the submit button.
  form.submit.insertAdjacentElement("beforebegin", forgot);
  append(screen, appLink(`/signup${carry}`, AUTH_COPY.login.noAccount), bookLink(false));
  scope.show(screen, AUTH_COPY.login.title);
}
