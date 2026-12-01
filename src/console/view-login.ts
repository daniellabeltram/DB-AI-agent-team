// Console sign-in (Wren's criteria C1-C11). One password field: type=password, autocomplete=current-password,
// paste and password managers allowed (WCAG 2.2 SC 3.3.8), no CAPTCHA, no timed step. Every failure shows the
// same message; the server never says which part was wrong.
import { ApiError, login } from "./api";
import { h, uid } from "./dom";

export const LOGIN_TEXT = {
  heading: "Agent Console",
  label: "Password",
  show: "Show password",
  hide: "Hide password",
  submit: "Sign in",
  failed: "That didn't work. Check your password and try again.",
  // Netlify's login rate limit is 5 per minute; the Blobs lockout (15 min) answers like any failure.
  tooMany: "Too many tries. Please wait a few minutes, then try again.",
  offline: "You're offline. Signing in needs a connection.",
  generic: "Something went wrong. Please try again.",
  empty: "Enter your password.",
} as const;

/** How long Sign in stays aria-disabled after a 429 (Netlify's window is 60 s). */
export const RATE_LIMIT_PAUSE_MS = 60_000;

export interface LoginOptions {
  notice?: string;
  onSignedIn: () => void;
}

export function renderLogin(main: HTMLElement, options: LoginOptions): void {
  const inputId = uid("console-password");
  const errorId = uid("console-login-error");
  const heading = h("h1", { text: LOGIN_TEXT.heading, attrs: { tabindex: "-1" } });
  const input = h("input", {
    class: "input",
    attrs: { id: inputId, type: "password", name: "password", autocomplete: "current-password", required: "", autocapitalize: "none", spellcheck: "false" },
  });
  input.autofocus = true;
  const toggle = h("button", { class: "btn btn--secondary console-login__toggle", text: LOGIN_TEXT.show, attrs: { type: "button", "aria-pressed": "false", "aria-controls": inputId } });
  const error = h("p", { class: "inline-error", attrs: { id: errorId, role: "alert" } });
  error.hidden = true;
  const submit = h("button", { class: "btn btn--primary btn--block", text: LOGIN_TEXT.submit, attrs: { type: "submit" } });
  const form = h("form", { class: "stack console-login", attrs: { novalidate: "", method: "post", action: "/console" } },
    h("div", { class: "field" },
      h("label", { class: "field__label", text: LOGIN_TEXT.label, attrs: { for: inputId } }),
      h("div", { class: "console-login__row" }, input, toggle),
      error),
    submit);
  main.append(heading);
  if (options.notice) main.append(h("p", { class: "banner banner--info", attrs: { role: "status" }, text: options.notice }));
  main.append(form);
  queueMicrotask(() => input.focus());

  let pausedUntil = 0;
  let busy = false;

  toggle.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    toggle.setAttribute("aria-pressed", String(show));
    toggle.textContent = show ? LOGIN_TEXT.hide : LOGIN_TEXT.show;
  });

  const showError = (message: string) => {
    error.textContent = message;
    error.hidden = false;
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", errorId);
    input.value = "";
    input.focus();
  };

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy || Date.now() < pausedUntil) return;
    if (!input.value) return showError(LOGIN_TEXT.empty);
    busy = true;
    submit.setAttribute("aria-disabled", "true");
    try {
      await login(input.value);
      input.value = "";
      options.onSignedIn();
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
        showError(LOGIN_TEXT.tooMany);
        setTimeout(() => submit.removeAttribute("aria-disabled"), RATE_LIMIT_PAUSE_MS);
        return;
      }
      if (err instanceof ApiError && err.code === "network") showError(LOGIN_TEXT.offline);
      else if (err instanceof ApiError && (err.status === 401 || err.status === 400)) showError(LOGIN_TEXT.failed);
      else showError(LOGIN_TEXT.generic);
    } finally {
      busy = false;
      if (Date.now() >= pausedUntil) submit.removeAttribute("aria-disabled");
    }
  });
}
