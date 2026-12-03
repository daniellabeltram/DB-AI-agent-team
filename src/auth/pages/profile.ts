// /account/profile: "Your profile", one field "Your name", Save and Cancel (owner request 2026-12-03).
// DENY-LISTED (src/auth/**). Owner: supabase-auth-engineer (Jana).
// The name is typed by the client (never prefilled from Google), checked here with the same rules as the database
// (checkDisplayName), saved with the client's own token to public.profiles.display_name, and shown only as text.
// Empty + Save removes the name (null). After a save: /account with "Saved.". No session: sign in, then come back here.
import { h } from "../../components/dom";
import { checkDisplayName, DISPLAY_NAME_MAX_LENGTH, getAuthApi } from "../api";
import { AUTH_COPY } from "../copy";
import { appLink, createAuthForm, fill, guarded, heading, messageFor, nameField, setFlash, type PageScope } from "./shared";

const HERE = "/account/profile";
const toLogin = (scope: PageScope): void => scope.env.navigate(`/login?next=${encodeURIComponent(HERE)}`, { replace: true });

export async function mountProfile(scope: PageScope): Promise<void> {
  const api = getAuthApi();
  const user = await api.currentUser();
  if (scope.cancelled) return;
  if (!user) {
    toLogin(scope);
    return;
  }

  const loaded = await api.getProfile();
  if (scope.cancelled) return;
  if (!loaded.ok) {
    if (loaded.code === "no_session") {
      toLogin(scope);
      return;
    }
    // Without the current value an empty field could wipe the name on Save, so no form until the read works.
    const retry = h("button", { type: "button", class: "btn btn--primary btn--block" }, AUTH_COPY.common.tryAgain);
    retry.addEventListener("click", guarded(retry, () => mountProfile(scope)));
    scope.show(
      h(
        "div",
        { class: "stack" },
        heading(AUTH_COPY.profile.title),
        h("p", { class: "error-summary", role: "alert", tabindex: "-1" }, AUTH_COPY.profile.loadFailed),
        retry,
        appLink("/account", AUTH_COPY.profile.backToAccount),
      ),
      AUTH_COPY.profile.title,
    );
    return;
  }

  const field = nameField({
    label: AUTH_COPY.profile.nameLabel,
    hint: fill(AUTH_COPY.profile.nameHint, { maxLength: DISPLAY_NAME_MAX_LENGTH }),
    value: loaded.displayName ?? "",
  });

  const form = createAuthForm(scope, {
    submitLabel: AUTH_COPY.profile.save,
    fields: [field],
    async onSubmit() {
      form.clearErrors();
      const checked = checkDisplayName(field.input.value);
      if (!checked.ok) {
        const message =
          checked.reason === "too_long"
            ? fill(AUTH_COPY.errors.nameTooLong, { maxLength: DISPLAY_NAME_MAX_LENGTH })
            : AUTH_COPY.errors.nameBadCharacter;
        form.fieldErrors([{ field, message }]);
        return;
      }
      form.setBusy(true, AUTH_COPY.profile.working);
      const result = await api.updateDisplayName(field.input.value);
      if (scope.cancelled) return;
      form.setBusy(false);
      if (result.ok) {
        setFlash(AUTH_COPY.profile.saved);
        scope.env.navigate("/account");
        return;
      }
      switch (result.code) {
        case "no_session":
          toLogin(scope);
          return;
        case "invalid_name":
          form.fieldErrors([{ field, message: messageFor(result.code) }]);
          return;
        case "rate_limited":
          form.generalError(messageFor(result.code));
          return;
        case "unavailable":
          form.generalError(AUTH_COPY.profile.saveFailed);
          return;
      }
    },
  });

  const screen = h(
    "div",
    { class: "stack" },
    heading(AUTH_COPY.profile.title),
    h("p", {}, AUTH_COPY.profile.intro),
    form.form,
    appLink("/account", AUTH_COPY.profile.cancel, "btn btn--secondary btn--block"),
  );
  scope.show(screen, AUTH_COPY.profile.title);
}
