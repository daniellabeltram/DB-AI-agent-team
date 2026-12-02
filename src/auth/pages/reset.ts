// /auth/reset-password: request a link, or (with a token_hash in the link) choose a new password after one tap (AR).
// DENY-LISTED (src/auth/**). One submit runs verifyEmailLink(hash, "recovery") and then setNewPassword.
import { h } from "../../components/dom";
import { getAuthApi } from "../api";
import { AUTH_COPY, PASSWORD_MIN_LENGTH } from "../copy";
import type { LinkParams } from "./confirm";
import {
  appLink, bookLink, createAuthForm, emailField, emailProblem, fill, heading, messageFor, newPasswordProblem, passwordField,
  setFlash, type PageScope,
} from "./shared";

export function mountReset(scope: PageScope, link: LinkParams): void {
  if (link.tokenHash && link.type === "recovery") return mountNewPassword(scope, link.tokenHash);
  mountRequest(scope);
}

function mountRequest(scope: PageScope): void {
  const api = getAuthApi();
  const email = emailField("email");
  const form = createAuthForm(scope, {
    submitLabel: AUTH_COPY.reset.submit,
    fields: [email],
    async onSubmit() {
      const problem = emailProblem(email.input.value);
      if (problem) return form.fieldErrors([{ field: email, message: problem }]);
      form.clearErrors();
      form.setBusy(true);
      const result = await api.requestPasswordReset(email.input.value);
      if (scope.cancelled) return;
      form.setBusy(false);
      if (!result.ok) {
        if (result.code === "invalid_email") return form.fieldErrors([{ field: email, message: messageFor(result.code) }]);
        return form.generalError(messageFor(result.code), [], { booking: result.code === "unavailable" });
      }
      // The same sentence for every address (AR-2).
      scope.show(
        h(
          "div",
          { class: "stack" },
          heading(AUTH_COPY.checkEmail.title),
          h("p", { role: "status" }, AUTH_COPY.reset.sent),
          appLink("/login", AUTH_COPY.common.backToLogin, "btn btn--secondary btn--block"),
        ),
        AUTH_COPY.checkEmail.title,
      );
    },
  });
  scope.show(
    h("div", { class: "stack" }, heading(AUTH_COPY.reset.title), h("p", { class: "text-secondary" }, AUTH_COPY.reset.intro), form.form, appLink("/login", AUTH_COPY.common.backToLogin)),
    AUTH_COPY.reset.title,
  );
}

function mountNewPassword(scope: PageScope, tokenHash: string): void {
  const api = getAuthApi();
  const password = passwordField({
    autocomplete: "new-password",
    label: AUTH_COPY.reset.newLabel,
    hint: fill(AUTH_COPY.signUp.passwordHint, { minLength: PASSWORD_MIN_LENGTH }),
  });
  // Once the link has been verified it is used up: a retry after a refused password skips straight to setNewPassword.
  let verified = false;

  const form = createAuthForm(scope, {
    submitLabel: AUTH_COPY.reset.newSubmit,
    fields: [password],
    async onSubmit() {
      // Check the length first, so a short password never burns the one-time link.
      const problem = newPasswordProblem(password.input.value);
      if (problem) return form.fieldErrors([{ field: password, message: problem }]);
      form.clearErrors();
      form.setBusy(true, AUTH_COPY.confirm.working);
      if (!verified) {
        const v = await api.verifyEmailLink(tokenHash, "recovery");
        if (scope.cancelled) return;
        if (!v.ok) {
          form.setBusy(false);
          if (v.code === "link_invalid") return showResetExpired(scope);
          return form.generalError(messageFor(v.code), [], { booking: v.code === "unavailable" });
        }
        verified = true;
      }
      const result = await api.setNewPassword(password.input.value);
      if (scope.cancelled) return;
      form.setBusy(false);
      if (result.ok) {
        setFlash(AUTH_COPY.reset.done);
        return scope.env.navigate("/account", { replace: true });
      }
      if (result.code === "no_session") return showResetExpired(scope);
      if (result.code === "password_too_short" || result.code === "password_rejected") {
        return form.fieldErrors([{ field: password, message: messageFor(result.code) }]);
      }
      form.generalError(messageFor(result.code), [], { booking: result.code === "unavailable" });
    },
  });
  scope.show(h("div", { class: "stack" }, heading(AUTH_COPY.reset.newTitle), form.form), AUTH_COPY.reset.newTitle);
}

function showResetExpired(scope: PageScope): void {
  const again = appLink("/auth/reset-password", AUTH_COPY.reset.requestNew, "btn btn--primary btn--block");
  scope.show(
    h("div", { class: "stack" }, heading(AUTH_COPY.reset.expiredTitle), h("p", {}, AUTH_COPY.reset.linkExpired), again, appLink("/login", AUTH_COPY.common.backToLogin), bookLink(false)),
    AUTH_COPY.reset.expiredTitle,
  );
}
