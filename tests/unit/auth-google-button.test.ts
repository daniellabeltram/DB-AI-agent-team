// @vitest-environment happy-dom
// Continue with Google on /login and /signup (D-009 A2 phase 1). The auth API and the PKCE leg are mocked: this file checks
// placement, labels, the "or" divider, what the click passes to start(), the failure message and the offline state.
// The leg itself is tested in auth-oauth.test.ts and the callback page in auth-callback.test.ts. Synthetic data only.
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
}));
const leg = vi.hoisted(() => ({ start: vi.fn(), finish: vi.fn(), abandon: vi.fn() }));
vi.mock("../../src/auth/api", () => ({ getAuthApi: () => api }));
vi.mock("../../src/auth/oauth", () => ({ getGoogleSignIn: () => leg }));

import { AUTH_COPY } from "../../src/auth/copy";
import { mountAuthPage } from "../../src/auth/pages/index";

const ORIGIN = "http://localhost:3000";
const navigate = vi.fn();
let root: HTMLElement;
let cleanup: (() => void) | undefined;

async function mount(path: string): Promise<void> {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(`${ORIGIN}${path}`);
  const url = new URL(path, ORIGIN);
  const page = mountAuthPage(url.pathname, root, { navigate, query: url.searchParams, origin: ORIGIN, initial: true });
  cleanup = page.cleanup;
  await page.ready;
}
const tick = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
const googleButton = (): HTMLButtonElement => {
  const b = root.querySelector<HTMLButtonElement>("button.google-btn");
  if (!b) throw new Error("no Google button");
  return b;
};

beforeEach(() => {
  root = document.createElement("main");
  document.body.replaceChildren(root);
  navigate.mockReset();
  for (const fn of [...Object.values(api), ...Object.values(leg)]) fn.mockReset();
  api.currentUser.mockResolvedValue(null);
  leg.start.mockResolvedValue({ ok: true });
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});
afterEach(() => cleanup?.());

describe.each([
  ["/login", "/login?next=%2Fbook%3Fpackage%3Dmini"],
  ["/signup", "/signup?next=%2Fbook%3Fpackage%3Dmini"],
])("%s", (route, withNext) => {
  it("shows Continue with Google above the email form, then an 'or' divider", async () => {
    await mount(route);
    const button = googleButton();
    const form = root.querySelector("form");
    expect(form).not.toBeNull();
    expect(button.compareDocumentPosition(form as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.closest("form")).toBeNull(); // not a submit of the email form
    expect(button.type).toBe("button");
    expect(button.textContent).toBe(AUTH_COPY.google.button);
    expect(AUTH_COPY.google.button).toBe("Continue with Google");
    // The G is decorative: the accessible name is the visible label alone (WCAG 2.5.3).
    const svg = button.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.querySelectorAll("path").length).toBe(4);
    expect(button.querySelector("img")).toBeNull();
    const divider = root.querySelector(".auth-divider");
    expect(divider?.textContent).toBe(AUTH_COPY.google.or);
    expect(button.compareDocumentPosition(divider as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((divider as Node).compareDocumentPosition(form as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No Google avatar, no Google host, no third-party script.
    expect(root.querySelector("script, iframe")).toBeNull();
    expect(root.innerHTML).not.toMatch(/accounts\.google|googleusercontent|gsi\/client/);
  });

  it("forgets a half-finished Google sign-in when the page opens", async () => {
    await mount(route);
    expect(leg.abandon).toHaveBeenCalledTimes(1);
  });

  it("passes only a safe next to start()", async () => {
    await mount(withNext);
    googleButton().click();
    await tick();
    expect(leg.start).toHaveBeenCalledWith({ next: "/book?package=mini" });
  });

  it("passes next: null when the next parameter is unsafe or missing", async () => {
    await mount(`${route}?next=${encodeURIComponent("//evil.example")}`);
    googleButton().click();
    await tick();
    expect(leg.start).toHaveBeenCalledWith({ next: null });
  });

  it("says 'Opening Google…' while leaving and ignores a second tap", async () => {
    let release: (v: unknown) => void = () => undefined;
    leg.start.mockReturnValue(new Promise((r) => (release = r)));
    await mount(route);
    const b = googleButton();
    b.click();
    b.click();
    await tick();
    expect(leg.start).toHaveBeenCalledTimes(1);
    expect(b.textContent).toBe(AUTH_COPY.google.working);
    expect(b.disabled).toBe(true);
    release({ ok: true });
    await tick();
  });

  it("shows one plain message when Google sign-in cannot start, and the email form still works", async () => {
    leg.start.mockResolvedValue({ ok: false, code: "unavailable" });
    await mount(route);
    googleButton().click();
    await tick();
    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(AUTH_COPY.google.startFailed);
    expect(googleButton().textContent).toBe(AUTH_COPY.google.button);
    expect(googleButton().disabled).toBe(false);
    expect(root.querySelector<HTMLInputElement>('input[type="email"]')?.disabled).toBe(false);
  });

  it("is disabled offline and enabled again when the connection returns", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await mount(route);
    expect(googleButton().disabled).toBe(true);
    googleButton().click();
    await tick();
    expect(leg.start).not.toHaveBeenCalled();
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    window.dispatchEvent(new Event("online"));
    expect(googleButton().disabled).toBe(false);
  });
});

it("/signup carries a consent line with the privacy link under the Google button; /login does not", async () => {
  await mount("/signup");
  const consent = [...root.querySelectorAll("p")].find((p) => p.textContent?.startsWith(AUTH_COPY.google.signUpConsent.split("{privacyLink}")[0] ?? "x"));
  expect(consent?.querySelector('a[href="/privacy"]')).not.toBeNull();
  cleanup?.();
  root.replaceChildren();
  await mount("/login");
  expect(root.textContent).not.toContain(AUTH_COPY.google.signUpConsent.split("{privacyLink}")[0]);
});
