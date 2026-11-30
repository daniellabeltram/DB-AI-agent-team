// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STATE_KEY, defaultState } from "../../src/components/booking-state";
import { mountShell } from "../../src/components/layout";
import { renderBook } from "../../src/pages/book";
import { renderHome } from "../../src/pages/home";
import { renderDepositReceived } from "../../src/pages/deposit-received";
import { renderPrivacy } from "../../src/pages/privacy";
import type { PageContext } from "../../src/pages/context";

function ctxFor(query = ""): PageContext {
  const app = document.createElement("div");
  document.body.replaceChildren(app);
  const shell = mountShell(app);
  return { shell, path: "/book", query: new URLSearchParams(query), navigate: () => undefined, initial: true };
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};
function seedReview(): void {
  Object.assign(defaultState(), {});
  const s = {
    ...defaultState(), step: 5, package: "portrait", preferred_date: "2099-01-01", time_of_day: "evening", location: "miami-beach",
    name: "Test Client", email: "test@example.com", consent: "yes", terms_accepted: "yes",
  };
  // A date far in the future is outside the 1-year window; use a fake clock instead.
  sessionStorage.setItem(STATE_KEY, JSON.stringify(s));
}

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  vi.useRealTimers();
});

describe("home", () => {
  it("has one h1, a primary button and five session links with exact names", () => {
    const ctx = ctxFor();
    renderHome(ctx);
    expect(ctx.shell.main.querySelectorAll("h1").length).toBe(1);
    expect(ctx.shell.main.querySelectorAll(".session-link").length).toBe(5);
    expect(ctx.shell.main.querySelector(".session-link")?.getAttribute("aria-label")).toBe("Mini, 30 minutes, 10 edited photos, $175");
    expect(ctx.shell.main.querySelectorAll("a.btn--primary").length).toBe(1);
    expect(document.querySelector('a[href^="mailto:"]')).not.toBeNull();
    expect(document.querySelector(".skip-link")?.textContent).toBe("Skip to main content");
  });
});

describe("wizard", () => {
  it("step 1 validates: no session shows the error summary and focuses it", () => {
    const ctx = ctxFor();
    renderBook(ctx);
    expect(ctx.shell.main.querySelector("h1")?.textContent).toBe("Step 1 of 5 · Choose your session");
    (ctx.shell.main.querySelector("form") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    expect(ctx.shell.main.querySelector(".error-summary h2")?.textContent).toBe("Please fix 1 thing");
    expect(ctx.shell.main.textContent).toContain("Please choose a session.");
    expect(document.activeElement?.classList.contains("error-summary")).toBe(true);
  });
  it("?package= preselects the session and Continue moves to step 2 with focus on the heading", () => {
    const ctx = ctxFor("package=family");
    renderBook(ctx);
    expect((ctx.shell.main.querySelector('input[value="family"]') as HTMLInputElement).checked).toBe(true);
    (ctx.shell.main.querySelector("form") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    expect(ctx.shell.main.querySelector("h1")?.textContent).toContain("Step 2 of 5");
    expect(document.activeElement?.tagName).toBe("H1");
  });
  it("Pay: POSTs the form, and only after a 2xx goes to the Stripe link", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2098-06-01T15:00:00Z"));
    seedReview();
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign, pathname: "/book", search: "" }, writable: true });
    const fetchMock = vi.fn(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const ctx = ctxFor();
    renderBook(ctx);
    const pay = ctx.shell.main.querySelector("#pay-button") as HTMLButtonElement;
    expect(pay.textContent).toBe("Pay $90.00 deposit with Stripe");
    pay.click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = (fetchMock.mock.calls as unknown as Array<[string, { body: string; method: string }]>)[0]!;
    expect(call[0]).toBe("/");
    const body = new URLSearchParams(call[1].body);
    expect(body.get("form-name")).toBe("booking");
    expect(body.get("bot-field")).toBe("");
    expect(body.get("deposit_cents")).toBe("9000");
    expect(assign).toHaveBeenCalledTimes(1);
    expect(String(assign.mock.calls[0]?.[0])).toMatch(/^https:\/\/buy\.stripe\.com\/.*client_reference_id=PB-/);
    vi.unstubAllGlobals();
  });
  it("Pay: a failed POST (500) never redirects, keeps answers and focuses the alert", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2098-06-01T15:00:00Z"));
    seedReview();
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign, pathname: "/book", search: "" }, writable: true });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    const ctx = ctxFor();
    renderBook(ctx);
    (ctx.shell.main.querySelector("#pay-button") as HTMLButtonElement).click();
    await flush();
    expect(assign).not.toHaveBeenCalled();
    const alert = ctx.shell.main.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toBe("We couldn't send your request. Nothing was charged. Please try again.");
    expect(document.activeElement).toBe(alert);
    expect((ctx.shell.main.querySelector("#pay-button") as HTMLButtonElement).disabled).toBe(false);
    expect(JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "{}").name).toBe("Test Client");
    vi.unstubAllGlobals();
  });
  it("Pay without the terms box shows the terms error and does not post", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2098-06-01T15:00:00Z"));
    const s = JSON.parse((seedReview(), sessionStorage.getItem(STATE_KEY) ?? "{}"));
    s.terms_accepted = "";
    sessionStorage.setItem(STATE_KEY, JSON.stringify(s));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const ctx = ctxFor();
    renderBook(ctx);
    (ctx.shell.main.querySelector("#pay-button") as HTMLButtonElement).click();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(ctx.shell.main.textContent).toContain("Please agree to the deposit terms.");
    vi.unstubAllGlobals();
  });
});

describe("deposit received and privacy", () => {
  it("without stored data shows the generic page and never claims a booking", () => {
    const ctx = ctxFor();
    renderDepositReceived(ctx);
    expect(ctx.shell.main.querySelector("h1")?.textContent).toBe("Deposit received");
    expect(ctx.shell.main.textContent).toContain("If you've just paid, Daniella will confirm your date by email.");
    expect(ctx.shell.main.textContent).not.toMatch(/\bBooked\b|\bConfirmed\b/);
    expect(ctx.shell.main.textContent).not.toContain("PB-");
  });
  it("with a stored ref shows the reference, the balance and clears the storage", () => {
    sessionStorage.setItem("lastBookingRef", "PB-20261221-K7Q3");
    sessionStorage.setItem("lastBookingPackage", "portrait");
    const ctx = ctxFor();
    renderDepositReceived(ctx);
    expect(ctx.shell.main.textContent).toContain("Booking reference PB-20261221-K7Q3");
    expect(ctx.shell.main.textContent).toContain("Your balance of $210.00 is due on the shoot day.");
    expect(sessionStorage.getItem("lastBookingRef")).toBeNull();
  });
  it("privacy has one h1 and h2 sections", () => {
    const ctx = ctxFor();
    renderPrivacy(ctx);
    expect(ctx.shell.main.querySelectorAll("h1").length).toBe(1);
    expect(ctx.shell.main.querySelectorAll("section h2").length).toBeGreaterThanOrEqual(6);
  });
});
