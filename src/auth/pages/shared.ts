// Shared pieces for the client account pages (contract P1 item 5). Owner: frontend-engineer (Piper).
//
// DENY-LISTED (src/auth/**): human-reviewed commits only. Loaded only inside the lazy auth chunk.
// Text goes in through textContent and DOM APIs only (strict CSP, no innerHTML). Every API error code maps to AUTH_COPY;
// a raw error string is never shown. Nothing here logs, stores or puts an email or password in a URL.

import { append, announce, clear, h, liveRegion, uid } from "../../components/dom";
import { isOnline, onConnectivityChange } from "../../components/connectivity";
import { UI, pageTitle } from "../../components/ui-text";
import type { AuthErrorCode } from "../api";
import { AUTH_COPY, PASSWORD_MIN_LENGTH } from "../copy";

/** What the main router gives a page. `navigate` keeps the memory session alive (no full page load). */
export interface AuthEnv {
  navigate(to: string, opts?: { replace?: boolean }): void;
  query: URLSearchParams;
  origin: string;
  /** True on the first render after a full page load: focus is not moved then. */
  initial: boolean;
}

/** Cleanup callbacks and a cancel flag, so a late async result never writes into the next page. */
export interface PageScope {
  root: HTMLElement;
  env: AuthEnv;
  /** Becomes true when the page is torn down. Check it after every await. */
  readonly cancelled: boolean;
  onCleanup(fn: () => void): void;
  /** Replace the page content with a screen. Moves focus to its h1 unless this is the first screen of a full load. */
  show(screen: HTMLElement, title: string): void;
}

export function createScope(root: HTMLElement, env: AuthEnv): { scope: PageScope; cleanup(): void } {
  const cleanups: Array<() => void> = [];
  let cancelled = false;
  let first = env.initial;
  const scope: PageScope = {
    root,
    env,
    get cancelled() {
      return cancelled;
    },
    onCleanup(fn) {
      cleanups.push(fn);
    },
    show(screen, title) {
      if (cancelled) return;
      document.title = pageTitle(title);
      clear(root);
      append(root, screen);
      if (!first) screen.querySelector<HTMLElement>("h1")?.focus();
      first = false;
    },
  };
  return {
    scope,
    cleanup() {
      cancelled = true;
      for (const fn of cleanups.splice(0)) fn();
    },
  };
}

/** Fill {placeholders}. The result is only ever used as text, never as HTML. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));
}

/** A same-origin path (with its query) or null. Rejects full URLs, "//", backslashes, control characters and the console. */
export function safeNext(raw: string | null | undefined, origin: string): string | null {
  if (typeof raw !== "string" || raw === "" || raw.length > 512) return null;
  if (raw[0] !== "/" || raw[1] === "/" || raw[1] === "\\") return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname).toLowerCase();
  } catch {
    return null;
  }
  if (decoded === "/console" || decoded.startsWith("/console/")) return null;
  const out = `${url.pathname}${url.search}`;
  // Normalization can turn "/.//evil.example" into "//evil.example" (protocol-relative): check the result, not just the input (N-1).
  if (/^\/[\/\\]/.test(out)) return null;
  return out;
}

/** Every API error code maps to one AUTH_COPY sentence. */
export function messageFor(code: AuthErrorCode): string {
  const e = AUTH_COPY.errors;
  switch (code) {
    case "invalid_email":
      return e.emailInvalid;
    case "password_too_short":
      return fill(e.passwordShort, { minLength: PASSWORD_MIN_LENGTH });
    case "password_rejected":
      return e.passwordRejected;
    case "bad_credentials":
      return e.badCredentials;
    case "email_not_confirmed":
      return e.emailNotConfirmed;
    case "rate_limited":
      return e.rateLimited;
    case "signups_closed":
      return e.signupsClosed;
    case "unavailable":
      return e.unavailable;
    case "link_invalid":
    case "no_session":
      return e.generic;
  }
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

/** Field-level email check (the API checks again). Returns a message or null. */
export function emailProblem(value: string): string | null {
  const email = value.trim();
  if (email === "") return AUTH_COPY.errors.emailRequired;
  return email.length <= 254 && EMAIL_SHAPE.test(email) ? null : AUTH_COPY.errors.emailInvalid;
}

/** Password check for sign-up and reset. Counts characters, as the API does. */
export function newPasswordProblem(value: string): string | null {
  if (value === "") return AUTH_COPY.errors.passwordRequired;
  return [...value].length >= PASSWORD_MIN_LENGTH ? null : fill(AUTH_COPY.errors.passwordShort, { minLength: PASSWORD_MIN_LENGTH });
}

// ---------- fields ----------

export interface TextField {
  root: HTMLElement;
  input: HTMLInputElement;
  setError(message: string | null): void;
}

interface FieldSpec {
  name: string;
  label: string;
  autocomplete: string;
  hint?: string;
  value?: string;
}

function buildField(spec: FieldSpec, inputAttrs: Record<string, string>, after?: (input: HTMLInputElement) => Node): TextField {
  const id = uid(`auth-${spec.name}`);
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const label = h("label", { class: "field__label", for: id }, spec.label);
  const hint = spec.hint ? h("p", { class: "field__hint", id: hintId }, spec.hint) : null;
  const input = h("input", { class: "input", id, name: spec.name, autocomplete: spec.autocomplete, required: true, "aria-required": "true", ...inputAttrs });
  input.value = spec.value ?? "";
  const root = h("div", { class: "field" }, label, hint, input);
  if (after) append(root, after(input));
  let errorEl: HTMLElement | null = null;
  const describe = (): void => {
    const ids = [hint ? hintId : "", errorEl ? errorId : ""].filter(Boolean);
    if (ids.length > 0) input.setAttribute("aria-describedby", ids.join(" "));
    else input.removeAttribute("aria-describedby");
  };
  describe();
  return {
    root,
    input,
    setError(message) {
      errorEl?.remove();
      errorEl = null;
      if (message) {
        errorEl = h("p", { class: "inline-error", id: errorId }, message);
        // Inserted before the Show password button so the button stays right after the field's input.
        input.insertAdjacentElement("afterend", errorEl);
        input.setAttribute("aria-invalid", "true");
      } else {
        input.removeAttribute("aria-invalid");
      }
      describe();
    },
  };
}

/** Email: type=email, never autocomplete="off". `autocomplete` is "username" on sign in, "email" elsewhere. */
export function emailField(autocomplete: "username" | "email", value = ""): TextField {
  return buildField(
    { name: "email", label: AUTH_COPY.common.emailLabel, autocomplete, value },
    { type: "email", inputmode: "email", autocapitalize: "off", spellcheck: "false" },
  );
}

/**
 * Password with a Show password button right after the input. Paste is never blocked. `minlength` is set only for new
 * passwords (a sign-in must not be blocked by a rule it never typed). The form is `novalidate`, so the browser's own
 * bubbles never replace our summary.
 */
export function passwordField(opts: { autocomplete: "current-password" | "new-password"; label: string; hint?: string }): TextField {
  const isNew = opts.autocomplete === "new-password";
  return buildField(
    { name: "password", label: opts.label, autocomplete: opts.autocomplete, ...(opts.hint ? { hint: opts.hint } : {}) },
    { type: "password", autocapitalize: "off", spellcheck: "false", ...(isNew ? { minlength: String(PASSWORD_MIN_LENGTH) } : {}) },
    (input) => {
      const toggle = h("button", { type: "button", class: "btn btn--secondary", "aria-pressed": "false" }, AUTH_COPY.common.showPassword);
      toggle.addEventListener("click", () => {
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        toggle.textContent = show ? AUTH_COPY.common.hidePassword : AUTH_COPY.common.showPassword;
        toggle.setAttribute("aria-pressed", String(show));
      });
      return toggle;
    },
  );
}

// ---------- the form frame: summary, status, busy and offline states ----------

export interface SummaryItem {
  field: TextField;
  message: string;
}

export interface AuthForm {
  form: HTMLFormElement;
  submit: HTMLButtonElement;
  /** Put field errors and the summary on screen and focus the summary. */
  fieldErrors(items: readonly SummaryItem[]): void;
  /** A failure that belongs to no field: one alert, with optional extra controls under the message. */
  generalError(message: string, extras?: readonly Node[], opts?: { booking?: boolean }): void;
  clearErrors(): void;
  /** In flight: the button shows `workingLabel`, aria-busy is on and a status line says the same. */
  setBusy(busy: boolean, workingLabel?: string): void;
  /** One polite status line (success text, "sent again"). */
  say(message: string): void;
}

export function createAuthForm(scope: PageScope, opts: { submitLabel: string; fields: readonly TextField[]; onSubmit(): void | Promise<void> }): AuthForm {
  const summaryHost = h("div", {});
  const status = liveRegion();
  const submit = h("button", { type: "submit", class: "btn btn--primary btn--block" }, opts.submitLabel);
  const offlineNote = h("p", { class: "banner banner--offline", id: uid("auth-offline"), role: "status" }, AUTH_COPY.errors.offline);
  offlineNote.hidden = true;
  const form = h("form", { class: "stack", novalidate: true }, summaryHost, ...opts.fields.map((f) => f.root), offlineNote, submit, status);

  let busy = false;
  let online = isOnline();
  const sync = (): void => {
    submit.disabled = busy || !online;
    if (!online) submit.setAttribute("aria-describedby", offlineNote.id);
    else submit.removeAttribute("aria-describedby");
    offlineNote.hidden = online;
  };
  sync();
  const stop = onConnectivityChange((now) => {
    online = now;
    sync();
    if (now) announce(status, UI.review.backOnline);
  });
  scope.onCleanup(stop);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (busy || !online) return;
    void opts.onSubmit();
  });

  const clearErrors = (): void => {
    clear(summaryHost);
    for (const f of opts.fields) f.setError(null);
  };

  return {
    form,
    submit,
    clearErrors,
    fieldErrors(items) {
      clearErrors();
      const list = h("ul", {});
      for (const item of items) {
        item.field.setError(item.message);
        const link = h("a", { href: `#${item.field.input.id}` }, `${item.field.root.querySelector("label")?.textContent ?? ""}: ${item.message}`);
        link.addEventListener("click", (e) => {
          e.preventDefault();
          item.field.input.focus();
        });
        list.appendChild(h("li", {}, link));
      }
      const summary = h("div", { class: "error-summary", tabindex: "-1", role: "group", "aria-labelledby": "auth-summary-title" }, h("h2", { id: "auth-summary-title" }, UI.fixCount(items.length)), list);
      summaryHost.appendChild(summary);
      summary.focus();
    },
    generalError(message, extras = [], gopts = {}) {
      clearErrors();
      const summary = h(
        "div",
        { class: "error-summary stack stack--tight", tabindex: "-1", role: "alert", "aria-labelledby": "auth-alert-title" },
        h("h2", { id: "auth-alert-title" }, AUTH_COPY.errors.summaryTitle),
        h("p", {}, message),
      );
      if (gopts.booking) append(summary, h("p", {}, AUTH_COPY.errors.unavailableBooking));
      append(summary, ...extras);
      summaryHost.appendChild(summary);
      summary.focus();
    },
    setBusy(value, workingLabel) {
      busy = value;
      form.setAttribute("aria-busy", String(value));
      submit.textContent = value && workingLabel ? workingLabel : opts.submitLabel;
      if (value && workingLabel) announce(status, workingLabel);
      sync();
    },
    say(message) {
      announce(status, message);
    },
  };
}

// ---------- small building blocks ----------

export function heading(text: string): HTMLHeadingElement {
  return h("h1", { tabindex: "-1" }, text);
}

/** An in-app link (the router handles it) styled as a text link with a 44 px target. */
export function appLink(href: string, text: string, cls = "link-block"): HTMLAnchorElement {
  return h("a", { class: cls, href, "data-link": "" }, text);
}

/** The "Book a session" link: booking never needs an account. */
export function bookLink(primary: boolean): HTMLAnchorElement {
  return appLink("/book", AUTH_COPY.common.book, primary ? "btn btn--primary btn--block" : "btn btn--secondary btn--block");
}

/** A line shown once on the next screen (for example "You're signed out."). Cleared when read. No personal data. */
let flashMessage: string | null = null;
export function setFlash(message: string): void {
  flashMessage = message;
}
export function takeFlash(): string | null {
  const m = flashMessage;
  flashMessage = null;
  return m;
}

/** A polite status paragraph (role=status), or null when there is nothing to say. */
export function statusLine(message: string | null): HTMLElement | null {
  return message ? h("p", { class: "banner banner--info", role: "status" }, message) : null;
}

/** Disable a button while its async action runs (resend, sign out). Returns a runner. */
export function guarded(button: HTMLButtonElement, action: () => Promise<void>): () => void {
  let running = false;
  return () => {
    if (running) return;
    running = true;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    void action().finally(() => {
      running = false;
      if (button.dataset["cooldown"] !== "on") button.disabled = false;
      button.removeAttribute("aria-busy");
    });
  };
}

export const RESEND_COOLDOWN_MS = 60_000;

/** After a rate-limited resend: say so politely and keep the button disabled for 60 s. Cleared on teardown. */
export function startResendCooldown(scope: PageScope, button: HTMLButtonElement, say: (message: string) => void): void {
  button.disabled = true;
  button.dataset["cooldown"] = "on";
  say(AUTH_COPY.checkEmail.resendCooldown);
  const timer = setTimeout(() => {
    delete button.dataset["cooldown"];
    button.disabled = false;
  }, RESEND_COOLDOWN_MS);
  scope.onCleanup(() => clearTimeout(timer));
}
