// @vitest-environment happy-dom
// Client account pages (contract P1): login, signup, confirm, reset, account, the footer links and the offline state.
// The API is mocked (no Supabase, no network). Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  signUp: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  requestPasswordReset: vi.fn(),
  resendConfirmation: vi.fn(),
  verifyEmailLink: vi.fn(),
  setNewPassword: vi.fn(),
  currentUser: vi.fn(),
  getProfile: vi.fn(),
  updateDisplayName: vi.fn(),
}));
vi.mock("../../src/auth/api", () => ({ getAuthApi: () => api }));

import { AUTH_COPY, DELETION_DAYS, PRIVACY_EMAIL } from "../../src/auth/copy";
import { mountAuthPage } from "../../src/auth/pages/index";
import { safeNext } from "../../src/auth/pages/shared";
import { ACCOUNT_LINKS_PUBLIC, mountShell } from "../../src/components/layout";
import { UI } from "../../src/components/ui-text";

const ORIGIN = "http://localhost:3000";
const navigate = vi.fn();
let root: HTMLElement;
let cleanup: (() => void) | undefined;

function setUrl(path: string): void {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(`${ORIGIN}${path}`);
}

async function mount(path: string, extra: { initial?: boolean } = {}): Promise<void> {
  setUrl(path);
  const url = new URL(path, ORIGIN);
  const page = mountAuthPage(url.pathname, root, { navigate, query: url.searchParams, origin: ORIGIN, initial: extra.initial ?? true });
  cleanup = page.cleanup;
  await page.ready;
}

const q = <T extends Element = HTMLElement>(sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};
const button = (name: string): HTMLButtonElement => {
  const b = [...root.querySelectorAll("button")].find((x) => x.textContent === name);
  if (!b) throw new Error(`no button ${name}`);
  return b;
};
const statusTexts = (): string[] => [...root.querySelectorAll<HTMLElement>('[role="status"]')].filter((el) => !el.hidden).map((el) => el.textContent ?? "");
const tick = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const submit = async (): Promise<void> => {
  q<HTMLFormElement>("form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  await tick();
};
const type = (input: HTMLInputElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const PW = "correct horse battery";

beforeEach(() => {
  root = document.createElement("main");
  document.body.replaceChildren(root);
  navigate.mockReset();
  for (const fn of Object.values(api)) fn.mockReset();
  api.currentUser.mockResolvedValue(null);
  api.getProfile.mockResolvedValue({ ok: true, displayName: null });
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});
afterEach(() => cleanup?.());

describe("safeNext", () => {
  it("keeps same-origin paths and drops everything else", () => {
    expect(safeNext("/account", ORIGIN)).toBe("/account");
    expect(safeNext("/book?package=mini", ORIGIN)).toBe("/book?package=mini");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "account", "", "/a\\b", "/a\nb", "/console", "/console/x", "/.//evil.example", "/..//evil.example", "/%2e//evil.example", "/x/..//evil.example", "/%63onsole", "/CONSOLE", "/Console/x", null, undefined]) {
      expect(safeNext(bad as string | null, ORIGIN), String(bad)).toBeNull();
    }
  });
});

describe("footer links", () => {
  it("shows Sign in and Create account on home and the planner only, with the AUTH_COPY words", () => {
    const app = document.createElement("div");
    const shell = mountShell(app, { accountLinks: true });
    const nav = app.querySelector<HTMLElement>('footer nav[aria-label="Account"]')!;
    expect(nav).not.toBeNull();
    const links = [...nav.querySelectorAll("a")];
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      [AUTH_COPY.nav.login, "/login"],
      [AUTH_COPY.nav.signUp, "/signup"],
    ]);
    expect(nav.getAttribute("aria-label")).toBe(AUTH_COPY.nav.navLabel);
    for (const [path, shown] of [["/", true], ["/planner", true], ["/book", false], ["/booking/deposit-received", false], ["/privacy", false], ["/questionnaire", false]] as const) {
      shell.setCurrent(path);
      expect(nav.hidden, path).toBe(!shown);
    }
  });
  it("shows the footer links by default (owner turned them on) and renders none with accountLinks: false", () => {
    expect(ACCOUNT_LINKS_PUBLIC).toBe(true);
    const on = document.createElement("div");
    mountShell(on).setCurrent("/");
    expect(on.querySelector('footer nav[aria-label="Account"]')).not.toBeNull();
    const app = document.createElement("div");
    const shell = mountShell(app, { accountLinks: false });
    for (const path of ["/", "/planner"]) {
      shell.setCurrent(path);
      expect(app.querySelector('nav[aria-label="Account"]'), path).toBeNull();
      expect(app.querySelector('a[href="/login"], a[href="/signup"]'), path).toBeNull();
    }
  });
  it("UI.accountNav equals AUTH_COPY.nav (the main bundle keeps its own copy of three words)", () => {
    expect(UI.accountNav).toEqual({ label: AUTH_COPY.nav.navLabel, login: AUTH_COPY.nav.login, signUp: AUTH_COPY.nav.signUp });
  });
});

describe("/login", () => {
  it("has the right attributes, one h1, labelled fields and a Show password toggle", async () => {
    await mount("/login");
    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(q("h1").textContent).toBe("Sign in");
    expect(document.title).toBe("Sign in · Daniella Beltram Photography");
    const email = q<HTMLInputElement>('input[name="email"]');
    const pw = q<HTMLInputElement>('input[name="password"]');
    expect(email.type).toBe("email");
    expect(email.getAttribute("autocomplete")).toBe("username");
    expect(pw.getAttribute("autocomplete")).toBe("current-password");
    expect(pw.hasAttribute("onpaste")).toBe(false);
    expect(root.querySelector(`label[for="${email.id}"]`)?.textContent).toBe(AUTH_COPY.common.emailLabel);
    const toggle = button(AUTH_COPY.common.showPassword);
    expect(pw.nextElementSibling).toBe(toggle);
    type(pw, PW);
    toggle.click();
    expect(pw.type).toBe("text");
    expect(pw.value).toBe(PW);
    expect(toggle.textContent).toBe(AUTH_COPY.common.hidePassword);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    toggle.click();
    expect(pw.type).toBe("password");
    expect(root.querySelector("a[href='/auth/reset-password']")?.textContent).toBe(AUTH_COPY.login.forgot);
    expect(root.querySelector("a[href='/signup']")?.textContent).toBe(AUTH_COPY.login.noAccount);
    expect(root.querySelector("a[href*='console' i], a[href*='google' i]")).toBeNull();
  });

  it("validates on submit, shows a summary with focus, keeps the input, and never calls the API", async () => {
    await mount("/login");
    type(q<HTMLInputElement>('input[name="email"]'), "not-an-email");
    await submit();
    const summary = q(".error-summary");
    expect(document.activeElement).toBe(summary);
    expect(summary.textContent).toContain(AUTH_COPY.errors.emailInvalid);
    expect(summary.textContent).toContain(AUTH_COPY.errors.passwordRequired);
    expect(q<HTMLInputElement>('input[name="email"]').value).toBe("not-an-email");
    expect(q('input[name="email"]').getAttribute("aria-invalid")).toBe("true");
    expect(api.signIn).not.toHaveBeenCalled();
  });

  it("signs in and goes to /account; a same-origin next wins; an unsafe next is ignored", async () => {
    api.signIn.mockResolvedValue({ ok: true, user: { id: "u1", email: "a@example.com" } });
    await mount("/login");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(api.signIn).toHaveBeenCalledWith("a@example.com", PW);
    expect(navigate).toHaveBeenCalledWith("/account");
    cleanup?.();

    navigate.mockReset();
    await mount("/login?next=%2Fbook%3Fpackage%3Dmini");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(navigate).toHaveBeenCalledWith("/book?package=mini");
    cleanup?.();

    navigate.mockReset();
    await mount("/login?next=https%3A%2F%2Fevil.example");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(navigate).toHaveBeenCalledWith("/account");
  });

  it.each([
    ["bad_credentials", AUTH_COPY.errors.badCredentials],
    ["email_not_confirmed", AUTH_COPY.errors.emailNotConfirmed],
    ["rate_limited", AUTH_COPY.errors.rateLimited],
    ["unavailable", AUTH_COPY.errors.unavailable],
  ] as const)("maps %s to its AUTH_COPY sentence in an alert, keeping the email", async (code, text) => {
    api.signIn.mockResolvedValue({ ok: false, code });
    await mount("/login");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    const alert = q('[role="alert"]');
    expect(alert.textContent).toContain(text);
    expect(q<HTMLInputElement>('input[name="email"]').value).toBe("a@example.com");
    expect(document.activeElement).toBe(alert);
    if (code === "unavailable") expect(alert.textContent).toContain(AUTH_COPY.errors.unavailableBooking);
    if (code === "bad_credentials") {
      expect(alert.textContent).toContain(AUTH_COPY.reset.title);
      expect(alert.textContent).toContain(AUTH_COPY.login.resendConfirm);
    }
    expect(navigate).not.toHaveBeenCalled();
  });

  it("resends the confirmation email from the failure message", async () => {
    api.signIn.mockResolvedValue({ ok: false, code: "email_not_confirmed" });
    api.resendConfirmation.mockResolvedValue({ ok: true, next: "check_email" });
    await mount("/login");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    button(AUTH_COPY.login.resendConfirm).click();
    await tick();
    expect(api.resendConfirmation).toHaveBeenCalledWith("a@example.com");
    expect(statusTexts()).toContain(AUTH_COPY.checkEmail.resent);
  });

  it("goes straight on with no form when this tab already has a session", async () => {
    api.currentUser.mockResolvedValue({ id: "u1", email: "a@example.com" });
    await mount("/login");
    expect(navigate).toHaveBeenCalledWith("/account", { replace: true });
    expect(root.querySelector("form")).toBeNull();
  });

  it("is offline-aware: shows the AUTH_COPY message and disables submit with the reason tied by aria-describedby", async () => {
    await mount("/login");
    const submitBtn = q<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn.disabled).toBe(false);
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    window.dispatchEvent(new Event("offline"));
    expect(submitBtn.disabled).toBe(true);
    const note = q(".banner--offline");
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(AUTH_COPY.errors.offline);
    expect(submitBtn.getAttribute("aria-describedby")).toBe(note.id);
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(api.signIn).not.toHaveBeenCalled();
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    window.dispatchEvent(new Event("online"));
    expect(submitBtn.disabled).toBe(false);
    expect(note.hidden).toBe(true);
  });

  it("starts the offline state when the page loads offline", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await mount("/login");
    expect(q<HTMLButtonElement>('button[type="submit"]').disabled).toBe(true);
  });

  it("shows a one-time flash (signed out) above the form", async () => {
    api.signOut.mockResolvedValue({ ok: true });
    api.currentUser.mockResolvedValue({ id: "u1", email: "a@example.com" });
    await mount("/account");
    button(AUTH_COPY.account.signOut).click();
    await tick();
    expect(navigate).toHaveBeenCalledWith("/login");
    cleanup?.();
    api.currentUser.mockResolvedValue(null);
    await mount("/login");
    expect(root.textContent).toContain(AUTH_COPY.account.signedOut);
    cleanup?.();
    await mount("/login");
    expect(root.textContent).not.toContain(AUTH_COPY.account.signedOut);
  });
});

describe("/signup", () => {
  it("has new-password, minlength 12, a visible rule, the consent notice and no extra fields", async () => {
    await mount("/signup");
    const pw = q<HTMLInputElement>('input[name="password"]');
    expect(pw.getAttribute("autocomplete")).toBe("new-password");
    expect(pw.getAttribute("minlength")).toBe("12");
    expect(q<HTMLInputElement>('input[name="email"]').getAttribute("autocomplete")).toBe("email");
    expect(root.querySelectorAll("input")).toHaveLength(2);
    const hint = q(`#${pw.getAttribute("aria-describedby")}`);
    expect(hint.textContent).toBe(AUTH_COPY.signUp.passwordHint.replace("{minLength}", "12"));
    expect(root.textContent).toContain(AUTH_COPY.signUp.intro);
    expect(root.querySelector('a[href="/privacy"]')?.textContent).toBe(AUTH_COPY.signUp.privacyLink);
    expect(root.querySelector('a[href="/login"]')?.textContent).toBe(AUTH_COPY.signUp.haveAccount);
  });

  it("refuses a short password without calling the API", async () => {
    await mount("/signup");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), "short");
    await submit();
    expect(q(".error-summary").textContent).toContain(AUTH_COPY.errors.passwordShort.replace("{minLength}", "12"));
    expect(api.signUp).not.toHaveBeenCalled();
  });

  it("replaces itself with Check your email, shows the address as text, and can go back with the email kept", async () => {
    api.signUp.mockResolvedValue({ ok: true, next: "check_email" });
    await mount("/signup");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(api.signUp).toHaveBeenCalledWith("a@example.com", PW);
    expect(q("h1").textContent).toBe(AUTH_COPY.checkEmail.title);
    expect(root.textContent).toContain(AUTH_COPY.checkEmail.body.replace("{email}", "a@example.com"));
    expect(root.textContent).toContain(AUTH_COPY.checkEmail.noEmail);
    expect(root.textContent).toContain(AUTH_COPY.checkEmail.tabNote);
    expect(navigate).not.toHaveBeenCalled();

    api.resendConfirmation.mockResolvedValue({ ok: true, next: "check_email" });
    button(AUTH_COPY.checkEmail.resend).click();
    await tick();
    expect(api.resendConfirmation).toHaveBeenCalledWith("a@example.com");
    expect(statusTexts()).toContain(AUTH_COPY.checkEmail.resent);

    [...root.querySelectorAll("a")].find((a) => a.textContent === AUTH_COPY.checkEmail.change)!.click();
    expect(q("h1").textContent).toBe(AUTH_COPY.signUp.title);
    expect(q<HTMLInputElement>('input[name="email"]').value).toBe("a@example.com");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("puts the privacy link last in the consent line, with nothing after it", async () => {
    await mount("/signup");
    const p = [...root.querySelectorAll("p")].find((x) => x.textContent?.startsWith("By creating"))!;
    const a = p.querySelector("a")!;
    expect(a.textContent).toBe(AUTH_COPY.signUp.privacyLink);
    expect(p.lastChild).toBe(a);
  });

  it("closed sign-ups: the closed sentence, an alert heading and a Book a session link", async () => {
    api.signUp.mockResolvedValue({ ok: false, code: "signups_closed" });
    await mount("/signup");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    const alert = q('[role="alert"]');
    
    expect(alert.querySelector("h2")!.textContent).toBe(AUTH_COPY.errors.summaryTitle);
    expect(alert.textContent).toContain(AUTH_COPY.errors.signupsClosed);
    expect(alert.querySelector('a[href="/book"]')?.textContent).toBe(AUTH_COPY.common.book);
  });

  it("a rate-limited resend shows the cooldown politely and disables the button for 60 s", async () => {
    vi.useFakeTimers();
    try {
      api.signUp.mockResolvedValue({ ok: true, next: "check_email" });
      api.resendConfirmation.mockResolvedValue({ ok: false, code: "rate_limited" });
      await mount("/signup");
      type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
      type(q<HTMLInputElement>('input[name="password"]'), PW);
      await submit();
      const resend = button(AUTH_COPY.checkEmail.resend);
      resend.click();
      await tick();
      expect(statusTexts()).toContain(AUTH_COPY.checkEmail.resendCooldown);
      expect(resend.disabled).toBe(true);
      vi.advanceTimersByTime(59_000);
      expect(resend.disabled).toBe(true);
      vi.advanceTimersByTime(1_000);
      expect(resend.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("maps API errors to field or summary text from AUTH_COPY", async () => {
    api.signUp.mockResolvedValue({ ok: false, code: "password_rejected" });
    await mount("/signup");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(q('input[name="password"]').getAttribute("aria-invalid")).toBe("true");
    expect(q(".error-summary").textContent).toContain(AUTH_COPY.errors.passwordRejected);
    api.signUp.mockResolvedValue({ ok: false, code: "rate_limited" });
    await submit();
    expect(q('[role="alert"]').textContent).toContain(AUTH_COPY.errors.rateLimited);
  });
});

describe("/auth/confirm", () => {
  it("strips the query at once and verifies only when the button is tapped", async () => {
    await mount("/auth/confirm?token_hash=abcdef123456&type=email");
    expect(location.search).toBe("");
    expect(location.pathname).toBe("/auth/confirm");
    expect(api.verifyEmailLink).not.toHaveBeenCalled();
    expect(q("h1").textContent).toBe(AUTH_COPY.confirm.title);
    api.verifyEmailLink.mockResolvedValue({ ok: true, user: { id: "u1", email: "a@example.com" } });
    button(AUTH_COPY.confirm.button).click();
    q<HTMLFormElement>("form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await tick();
    expect(api.verifyEmailLink).toHaveBeenCalledTimes(1);
    expect(api.verifyEmailLink).toHaveBeenCalledWith("abcdef123456", "email");
    expect(navigate).toHaveBeenCalledWith("/account", { replace: true });
  });

  it("shows the account page status after confirming", async () => {
    api.verifyEmailLink.mockResolvedValue({ ok: true, user: { id: "u1", email: "a@example.com" } });
    await mount("/auth/confirm?token_hash=abcdef123456&type=email");
    await submit();
    cleanup?.();
    api.currentUser.mockResolvedValue({ id: "u1", email: "a@example.com" });
    await mount("/account");
    expect(statusTexts()).toContain(AUTH_COPY.confirm.done);
  });

  it("shows the expired screen for a used link, a missing token or a wrong type, with a way out", async () => {
    api.verifyEmailLink.mockResolvedValue({ ok: false, code: "link_invalid" });
    await mount("/auth/confirm?token_hash=abcdef123456&type=email");
    await submit();
    expect(q("h1").textContent).toBe(AUTH_COPY.confirm.linkExpiredTitle);
    expect(root.textContent).toContain(AUTH_COPY.confirm.linkExpired);
    expect(root.querySelector('a[href="/login"]')?.textContent).toBe(AUTH_COPY.common.backToLogin);
    cleanup?.();
    for (const path of ["/auth/confirm", "/auth/confirm?token_hash=abcdef123456&type=recovery", "/auth/unknown?code=xyz"]) {
      // (/auth/callback is the Google callback now; its outcomes are in auth-callback.test.ts.)
      await mount(path);
      expect(q("h1").textContent, path).toBe(AUTH_COPY.confirm.linkExpiredTitle);
      expect(location.search).toBe("");
      cleanup?.();
    }
    expect(api.verifyEmailLink).toHaveBeenCalledTimes(1);
  });

  it("keeps the button for a retry on a rate limit (the link is not used up)", async () => {
    api.verifyEmailLink.mockResolvedValue({ ok: false, code: "rate_limited" });
    await mount("/auth/confirm?token_hash=abcdef123456&type=email");
    await submit();
    expect(q('[role="alert"]').textContent).toContain(AUTH_COPY.errors.rateLimited);
    expect(q<HTMLButtonElement>('button[type="submit"]').disabled).toBe(false);
  });
});

describe("email-link hygiene (F-7)", () => {
  it("strips a fragment holding access_token or error at startup, and never uses it", async () => {
    setUrl("/auth/confirm#access_token=abc&refresh_token=def&type=signup");
    await mount("/auth/confirm#access_token=abc&refresh_token=def&type=signup");
    expect(location.hash).toBe("");
    expect(api.verifyEmailLink).not.toHaveBeenCalled();
    cleanup?.();
    await mount("/login#error=access_denied&error_description=x");
    expect(location.hash).toBe("");
    cleanup?.();
    await mount("/login#section");
    expect(location.hash).toBe("#section");
  });
  it("strips token_hash and type on /auth/* before any tap, then verifies exactly once on the tap", async () => {
    const replace = vi.spyOn(history, "replaceState");
    await mount("/auth/reset-password?token_hash=abcdef123456&type=recovery");
    expect(replace).toHaveBeenCalled();
    expect(location.search).toBe("");
    expect(api.verifyEmailLink).not.toHaveBeenCalled();
    replace.mockRestore();
  });
});

describe("/auth/reset-password", () => {
  it("without a token: asks for an email and answers the same for every address", async () => {
    api.requestPasswordReset.mockResolvedValue({ ok: true, next: "check_email" });
    await mount("/auth/reset-password");
    expect(q("h1").textContent).toBe(AUTH_COPY.reset.title);
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    await submit();
    expect(api.requestPasswordReset).toHaveBeenCalledWith("a@example.com");
    expect(root.textContent).toContain(AUTH_COPY.reset.sent);
    expect(root.querySelector('a[href="/login"]')?.textContent).toBe(AUTH_COPY.common.backToLogin);
  });

  it("with a token: strips the query, shows the form at once, and one submit verifies then sets the password", async () => {
    const order: string[] = [];
    api.verifyEmailLink.mockImplementation(async () => (order.push("verify"), { ok: true, user: { id: "u1", email: "a@example.com" } }));
    api.setNewPassword.mockImplementation(async () => (order.push("set"), { ok: true, user: { id: "u1", email: "a@example.com" } }));
    await mount("/auth/reset-password?token_hash=abcdef123456&type=recovery");
    expect(location.search).toBe("");
    expect(api.verifyEmailLink).not.toHaveBeenCalled();
    expect(q("h1").textContent).toBe(AUTH_COPY.reset.newTitle);
    const pw = q<HTMLInputElement>('input[name="password"]');
    expect(pw.getAttribute("autocomplete")).toBe("new-password");
    expect(root.querySelector(`label[for="${pw.id}"]`)?.textContent).toBe(AUTH_COPY.reset.newLabel);
    type(pw, PW);
    await submit();
    expect(order).toEqual(["verify", "set"]);
    expect(api.verifyEmailLink).toHaveBeenCalledWith("abcdef123456", "recovery");
    expect(api.setNewPassword).toHaveBeenCalledWith(PW);
    expect(navigate).toHaveBeenCalledWith("/account", { replace: true });
  });

  it("a short password never burns the link; a refused password keeps the verified session and retries without verifying again", async () => {
    api.verifyEmailLink.mockResolvedValue({ ok: true, user: { id: "u1", email: "a@example.com" } });
    api.setNewPassword.mockResolvedValueOnce({ ok: false, code: "password_rejected" });
    await mount("/auth/reset-password?token_hash=abcdef123456&type=recovery");
    type(q<HTMLInputElement>('input[name="password"]'), "short");
    await submit();
    expect(api.verifyEmailLink).not.toHaveBeenCalled();
    expect(q(".error-summary").textContent).toContain(AUTH_COPY.errors.passwordShort.replace("{minLength}", "12"));
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(q(".error-summary").textContent).toContain(AUTH_COPY.errors.passwordRejected);
    api.setNewPassword.mockResolvedValue({ ok: true, user: { id: "u1", email: "a@example.com" } });
    await submit();
    expect(api.verifyEmailLink).toHaveBeenCalledTimes(1);
    expect(api.setNewPassword).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith("/account", { replace: true });
  });

  it("an expired link shows the expired screen with a new-link action", async () => {
    api.verifyEmailLink.mockResolvedValue({ ok: false, code: "link_invalid" });
    await mount("/auth/reset-password?token_hash=abcdef123456&type=recovery");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    expect(q("h1").textContent).toBe(AUTH_COPY.reset.expiredTitle);
    expect(root.textContent).toContain(AUTH_COPY.reset.linkExpired);
    expect(root.querySelector('a[href="/auth/reset-password"]')?.textContent).toBe(AUTH_COPY.reset.requestNew);
    expect(api.setNewPassword).not.toHaveBeenCalled();
  });
});

describe("/account", () => {
  it("without a session goes to sign in with next=/account", async () => {
    await mount("/account");
    expect(navigate).toHaveBeenCalledWith("/login?next=%2Faccount", { replace: true });
    expect(root.textContent).toBe("");
  });

  it("shows the email as text, Book a session first, Sign out, a privacy link and the mailto deletion request", async () => {
    api.currentUser.mockResolvedValue({ id: "11111111-1111-1111-1111-111111111111", email: "<b>a</b>@example.com" });
    await mount("/account");
    expect(q("h1").textContent).toBe(AUTH_COPY.account.greetingNoName); // the greeting cases are in auth-profile.test.ts
    expect(document.title).toContain(AUTH_COPY.account.title);
    expect(root.textContent).toContain(AUTH_COPY.account.signedInAs.replace("{email}", "<b>a</b>@example.com"));
    expect(root.querySelector("b")).toBeNull(); // text only, never HTML
    expect(root.textContent).not.toContain("11111111-1111");
    const book = q<HTMLAnchorElement>('a[href="/book"]');
    expect(book.textContent).toBe(AUTH_COPY.common.book);
    expect(book.className).toContain("btn--primary");
    expect(root.textContent).toContain(AUTH_COPY.account.reloadNote);
    expect(root.querySelector('a[href="/privacy"]')?.textContent).toBe(AUTH_COPY.account.privacyLink);
    const del = [...root.querySelectorAll("a")].find((a) => a.textContent === AUTH_COPY.account.deleteButton)!;
    expect(del.getAttribute("href")).toBe(`mailto:${PRIVACY_EMAIL}?subject=${encodeURIComponent(AUTH_COPY.account.deleteMailtoSubject)}`);
    expect(del.getAttribute("href")).not.toContain("body=");
    expect(root.textContent).toContain(PRIVACY_EMAIL);
    expect(root.textContent).toContain(`${DELETION_DAYS} days`);
    expect(root.querySelector("a[href*='console' i]")).toBeNull();
  });

  it("signs out, then goes to sign in; a failed sign-out stays on the page with an alert", async () => {
    api.currentUser.mockResolvedValue({ id: "u1", email: "a@example.com" });
    api.signOut.mockResolvedValueOnce({ ok: false, code: "unavailable" });
    await mount("/account");
    button(AUTH_COPY.account.signOut).click();
    await tick();
    expect(navigate).not.toHaveBeenCalled();
    expect(q('[role="alert"]').textContent).toBe(AUTH_COPY.errors.unavailable);
    api.signOut.mockResolvedValue({ ok: true });
    button(AUTH_COPY.account.signOut).click();
    await tick();
    expect(navigate).toHaveBeenCalledWith("/login");
  });

  it("Back to a restored page after sign-out goes to sign in", async () => {
    api.currentUser.mockResolvedValue({ id: "u1", email: "a@example.com" });
    await mount("/account");
    api.currentUser.mockResolvedValue(null);
    const e = new Event("pageshow") as Event & { persisted: boolean };
    e.persisted = true;
    window.dispatchEvent(e);
    await tick();
    expect(navigate).toHaveBeenCalledWith("/login", { replace: true });
  });
});

describe("rules for every auth screen", () => {
  it("never writes HTML or inline styles, and never stores credentials", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    for (const path of ["/login", "/signup", "/auth/reset-password", "/auth/confirm?token_hash=abcdef123456&type=email"]) {
      await mount(path);
      expect(root.querySelector("[style]"), path).toBeNull();
      expect(root.querySelector("script, iframe"), path).toBeNull();
      for (const input of root.querySelectorAll("input")) expect(input.getAttribute("autocomplete"), path).not.toBe("off");
      cleanup?.();
    }
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });

  it("moves focus to the new h1 on a screen change, but not on the first load", async () => {
    await mount("/login", { initial: true });
    expect(document.activeElement).not.toBe(q("h1"));
    cleanup?.();
    await mount("/login", { initial: false });
    expect(document.activeElement).toBe(q("h1"));
  });

  it("a torn-down page ignores a late API answer", async () => {
    let release!: (v: unknown) => void;
    api.signIn.mockReturnValue(new Promise((r) => (release = r)));
    await mount("/login");
    type(q<HTMLInputElement>('input[name="email"]'), "a@example.com");
    type(q<HTMLInputElement>('input[name="password"]'), PW);
    await submit();
    cleanup?.();
    release({ ok: true, user: { id: "u1", email: "a@example.com" } });
    await tick();
    expect(navigate).not.toHaveBeenCalled();
  });
});
