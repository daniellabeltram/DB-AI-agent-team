// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STATE_KEY, defaultState } from "../../src/components/booking-state";
import { mountShell } from "../../src/components/layout";
import { renderBook } from "../../src/pages/book";
import { renderHome } from "../../src/pages/home";
import { renderDepositReceived } from "../../src/pages/deposit-received";
import { renderPrivacy } from "../../src/pages/privacy";
import { getOrCreateBookingRef } from "../../src/lib/booking-ref";
import { PAYMENT_LINKS } from "../../src/content/payment-links";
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
function seedReview(pkg = "engagement"): void {
  const s = {
    ...defaultState(), step: 5, package: pkg, preferred_date: "2099-01-01", time_of_day: "evening", location: "boynton-beach",
    name: "Test Client", email: "test@example.com", consent: "yes", terms_accepted: pkg === "school-play" ? "" : "yes",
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
  it("has one h1, a primary button and eight session rows (nine links) with the visible text as the name", () => {
    const ctx = ctxFor();
    renderHome(ctx);
    expect(ctx.shell.main.querySelectorAll("h1").length).toBe(1);
    expect(ctx.shell.main.querySelectorAll(".session-link").length).toBe(8);
    const first = ctx.shell.main.querySelector(".session-link");
    expect(first?.hasAttribute("aria-label")).toBe(false); // the visible text is the accessible name (SC 2.5.3)
    expect(first?.textContent).toContain("Professional Headshots");
    expect(first?.textContent).toContain("$200");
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
    const ctx = ctxFor("package=engagement");
    renderBook(ctx);
    expect((ctx.shell.main.querySelector('input[value="engagement"]') as HTMLInputElement).checked).toBe(true);
    (ctx.shell.main.querySelector("form") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    expect(ctx.shell.main.querySelector("h1")?.textContent).toContain("Step 2 of 5");
    expect(document.activeElement?.tagName).toBe("H1");
  });
  it("removed packages in an old link (?package=family) fall back to Choose a session", () => {
    for (const old of ["mini", "portrait", "couples", "family", "event"]) {
      sessionStorage.clear();
      const ctx = ctxFor(`package=${old}`);
      renderBook(ctx);
      expect(ctx.shell.main.querySelectorAll('input[name="package"]:checked').length, old).toBe(0);
    }
  });
  it.each([
    ["headshots", "$40.00", 4000],
    ["headshots-rush", "$50.00", 5000],
    ["engagement", "$140.00", 14000],
    ["graduation", "$110.00", 11000],
    ["adult-birthday", "$150.00", 15000],
    ["baby-toddler", "$70.00", 7000],
    ["kids-birthday", "$100.00", 10000],
    ["real-estate", "$50.00", 5000],
  ])("Pay %s: POSTs the form with the right cents, and only after a 2xx goes to that package's own Stripe link", async (pkg, deposit, depositCents) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2098-06-01T15:00:00Z"));
    seedReview(pkg);
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign, pathname: "/book", search: "" }, writable: true });
    const fetchMock = vi.fn(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const ctx = ctxFor();
    renderBook(ctx);
    const pay = ctx.shell.main.querySelector("#pay-button") as HTMLButtonElement;
    expect(pay.textContent).toBe(`Pay ${deposit} deposit with Stripe`);
    pay.click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = (fetchMock.mock.calls as unknown as Array<[string, { body: string; method: string }]>)[0]!;
    expect(call[0]).toBe("/");
    const body = new URLSearchParams(call[1].body);
    expect(body.get("form-name")).toBe("booking");
    expect(body.get("bot-field")).toBe("");
    expect(body.get("package")).toBe(pkg);
    expect(body.get("deposit_cents")).toBe(String(depositCents));
    expect(body.get("total_cents")).toBe(String(depositCents * 5));
    expect(body.get("balance_cents")).toBe(String(depositCents * 4));
    expect(body.get("terms_accepted")).toBe("yes");
    expect(body.has("headshots_delivery")).toBe(false);
    expect(body.get("event_hours") ?? "").toBe("");
    expect(assign).toHaveBeenCalledTimes(1);
    const url = new URL(String(assign.mock.calls[0]?.[0]));
    expect(url.origin).toBe("https://buy.stripe.com");
    expect(url.pathname).toBe(new URL(PAYMENT_LINKS[pkg as keyof typeof PAYMENT_LINKS]).pathname);
    expect(url.searchParams.get("client_reference_id")).toMatch(/^PB-/);
    expect(url.searchParams.get("prefilled_email")).toBe("test@example.com");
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

describe("Headshots Delivery group (step 1)", () => {
  const delivery = (ctx: PageContext): HTMLFieldSetElement | null =>
    ctx.shell.main.querySelector<HTMLFieldSetElement>('fieldset[id^="g-headshots_delivery"]');
  const live = (ctx: PageContext): string => [...ctx.shell.main.querySelectorAll('[role="status"]')].map((n) => n.textContent).join("|");

  it("shows eight cards and no rush card, with the Headshots price line '$200 or $250 rush'", () => {
    const ctx = ctxFor();
    renderBook(ctx);
    const cards = ctx.shell.main.querySelectorAll("label.choice-card");
    expect(cards).toHaveLength(8);
    expect(ctx.shell.main.querySelector('input[name="package"][value="headshots-rush"]')).toBeNull();
    expect(cards[0]!.querySelector(".choice-card__price")?.textContent).toBe("$200 or $250 rush");
    expect(cards[7]!.textContent).toContain("School Plays");
    expect(delivery(ctx)).toBeNull();
  });

  it("selecting Headshots shows a Delivery fieldset directly after the card; Standard is the default", () => {
    const ctx = ctxFor();
    renderBook(ctx);
    const radio = ctx.shell.main.querySelector<HTMLInputElement>('input[name="package"][value="headshots"]')!;
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
    const fs = delivery(ctx)!;
    expect(fs).not.toBeNull();
    expect(fs.querySelector("legend")?.textContent).toContain("Delivery");
    expect(radio.closest("label.choice-card")!.nextElementSibling).toBe(fs);
    const std = ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-standard")!;
    const rush = ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-rush")!;
    expect(std.checked).toBe(true);
    expect(rush.checked).toBe(false);
    expect(std.closest(".segmented")).not.toBeNull();
    expect(JSON.parse(sessionStorage.getItem(STATE_KEY)!).package).toBe("headshots");
    expect(live(ctx)).toContain("Two delivery options: Standard $200, or Rush $250. Standard is selected.");
  });

  it("Rush sets package=headshots-rush, announces it and updates the hint; Standard goes back", () => {
    const ctx = ctxFor("package=headshots");
    renderBook(ctx);
    const rush = ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-rush")!;
    rush.checked = true;
    rush.dispatchEvent(new Event("change", { bubbles: true }));
    expect(JSON.parse(sessionStorage.getItem(STATE_KEY)!).package).toBe("headshots-rush");
    expect(live(ctx)).toContain("Rush selected. $250, with a $50 deposit today.");
    expect(ctx.shell.main.querySelector("#headshots-delivery-hint")?.textContent).toBe("$250, with a $50 deposit today.");
    const std = ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-standard")!;
    std.checked = true;
    std.dispatchEvent(new Event("change", { bubbles: true }));
    expect(JSON.parse(sessionStorage.getItem(STATE_KEY)!).package).toBe("headshots");
    expect(live(ctx)).toContain("Standard selected. $200, with a $40 deposit today.");
  });

  it("choosing another card removes the Delivery group", () => {
    const ctx = ctxFor("package=headshots");
    renderBook(ctx);
    expect(delivery(ctx)).not.toBeNull();
    const eng = ctx.shell.main.querySelector<HTMLInputElement>('input[name="package"][value="engagement"]')!;
    eng.checked = true;
    eng.dispatchEvent(new Event("change", { bubbles: true }));
    expect(delivery(ctx)).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(STATE_KEY)!).package).toBe("engagement");
  });

  it("re-selecting the Headshots card keeps Rush", () => {
    const ctx = ctxFor("package=headshots-rush");
    renderBook(ctx);
    const card = ctx.shell.main.querySelector<HTMLInputElement>('input[name="package"][value="headshots"]')!;
    expect(card.checked).toBe(true); // Rush lives inside the Headshots card
    card.dispatchEvent(new Event("change", { bubbles: true }));
    expect(JSON.parse(sessionStorage.getItem(STATE_KEY)!).package).toBe("headshots-rush");
    expect(ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-rush")!.checked).toBe(true);
  });

  it("/book?package=headshots-rush preselects Rush", () => {
    const ctx = ctxFor("package=headshots-rush");
    renderBook(ctx);
    expect(ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-rush")!.checked).toBe(true);
    expect(ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-standard")!.checked).toBe(false);
  });

  it("Change from review to Rush updates the amounts", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2098-06-01T15:00:00Z"));
    seedReview("headshots");
    const ctx = ctxFor();
    renderBook(ctx);
    expect(ctx.shell.main.querySelector("#pay-button")?.textContent).toBe("Pay $40.00 deposit with Stripe");
    expect(ctx.shell.main.querySelector(".price-list")?.textContent).toContain("$200.00");
    const change = [...ctx.shell.main.querySelectorAll("a.summary__change")].find((a) => a.textContent?.includes("session"))!;
    (change as HTMLElement).click();
    expect(ctx.shell.main.querySelector("h1")?.textContent).toContain("Step 1 of 5");
    const rush = ctx.shell.main.querySelector<HTMLInputElement>("#headshots-delivery-rush")!;
    rush.checked = true;
    rush.dispatchEvent(new Event("change", { bubbles: true }));
    (ctx.shell.main.querySelector("form") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    expect(ctx.shell.main.querySelector("h1")?.textContent).toContain("Step 5 of 5");
    expect(ctx.shell.main.querySelector("#pay-button")?.textContent).toBe("Pay $50.00 deposit with Stripe");
    const list = ctx.shell.main.querySelector(".price-list")?.textContent ?? "";
    expect(list).toContain("$250.00");
    expect(list).toContain("$200.00"); // balance
    await flush();
    expect(live(ctx)).toContain("Your session total is now $250.00. Deposit $50.00.");
  });
});

describe("School Plays quote request (step 5)", () => {
  const goReview = (): { ctx: PageContext; assign: ReturnType<typeof vi.fn> } => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2098-06-01T15:00:00Z"));
    seedReview("school-play");
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign, pathname: "/book", search: "" }, writable: true });
    const ctx = ctxFor();
    renderBook(ctx);
    return { ctx, assign };
  };

  it("heading, What happens next, and nothing about money, terms or Stripe", () => {
    const { ctx } = goReview();
    const main = ctx.shell.main;
    expect(main.querySelector("h1")?.textContent).toBe("Step 5 of 5 · Review & send");
    expect(main.querySelector("#next-heading")?.textContent).toBe("What happens next");
    expect(main.querySelector("dl.price-list")).toBeNull();
    expect(main.querySelector('input[name="terms_accepted"]')).toBeNull();
    expect(main.querySelector("#pay-button")).toBeNull();
    expect(main.querySelector("#send-quote")?.textContent).toBe("Send quote request");
    expect(main.textContent).not.toMatch(/Stripe|\$\d|\bPay\b|checkout/i);
  });

  it("2xx: the POST has package=school-play and no amounts, terms or event_hours; no navigation; Request received is focused", async () => {
    const { ctx, assign } = goReview();
    const fetchMock = vi.fn(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const before = window.location.pathname;
    (ctx.shell.main.querySelector("#send-quote") as HTMLButtonElement).click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = new URLSearchParams((fetchMock.mock.calls as unknown as Array<[string, { body: string }]>)[0]![1].body);
    expect(body.get("form-name")).toBe("booking");
    expect(body.get("bot-field")).toBe("");
    expect(body.get("package")).toBe("school-play");
    expect(body.get("subject")).toMatch(/^Quote request PB-/);
    for (const f of ["total_cents", "deposit_cents", "balance_cents", "terms_accepted", "event_hours"]) expect(body.get(f) ?? "", f).toBe("");
    expect(assign).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe(before);
    const h1 = ctx.shell.main.querySelector("h1")!;
    expect(h1.textContent).toBe("Request received");
    expect(document.activeElement).toBe(h1);
    const text = ctx.shell.main.textContent ?? "";
    expect(text).not.toMatch(/\b(Booked|Confirmed)\b/);
    expect(text).not.toMatch(/Stripe|Pay\b/);
    expect(text).toContain("you have not paid anything");
    expect(sessionStorage.getItem(STATE_KEY)).toBeNull();
    expect(sessionStorage.getItem("lastBookingRef")).toBeNull();
    expect(sessionStorage.getItem("lastBookingPackage")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("is aria-busy and disabled while sending, and a double click sends one request", async () => {
    const { ctx } = goReview();
    let release: (r: Response) => void = () => undefined;
    const fetchMock = vi.fn(() => new Promise<Response>((res) => (release = res)));
    vi.stubGlobal("fetch", fetchMock);
    const btn = ctx.shell.main.querySelector("#send-quote") as HTMLButtonElement;
    btn.click();
    btn.click();
    await flush();
    expect(btn.getAttribute("aria-busy")).toBe("true");
    expect(btn.disabled).toBe(true);
    btn.click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release(new Response("", { status: 200 }));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("500: keeps the input, shows the failed message (never 'Nothing was charged'), and offers Email Daniella after 3 failures", async () => {
    const { ctx, assign } = goReview();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    const main = ctx.shell.main;
    const failed = "We couldn't send your request just now. Your answers are still here. Please try again.";
    for (let i = 1; i <= 3; i++) {
      (main.querySelector("#send-quote") as HTMLButtonElement).click();
      await flush();
      const alert = main.querySelector('[role="alert"]') as HTMLElement;
      expect(alert.textContent).toContain(failed);
      expect(alert.textContent).not.toContain("Nothing was charged");
      expect(document.activeElement).toBe(alert);
      expect((main.querySelector("#send-quote") as HTMLButtonElement).disabled).toBe(false);
      expect((main.querySelector("#send-quote") as HTMLButtonElement).getAttribute("aria-busy")).toBe("false");
      expect(alert.querySelector('a[href^="mailto:"]') !== null, `after ${i} failure(s)`).toBe(i >= 3);
    }
    expect(assign).not.toHaveBeenCalled();
    expect(main.querySelector("h1")?.textContent).toBe("Step 5 of 5 · Review & send");
    expect(JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "{}").name).toBe("Test Client");
    vi.unstubAllGlobals();
  });

  it("a network error behaves like a 500", async () => {
    const { ctx, assign } = goReview();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    (ctx.shell.main.querySelector("#send-quote") as HTMLButtonElement).click();
    await flush();
    expect(assign).not.toHaveBeenCalled();
    expect(ctx.shell.main.querySelector('[role="alert"]')?.textContent).toContain("We couldn't send your request just now");
    vi.unstubAllGlobals();
  });

  it("N-1: after a quote is sent the pending booking ref is gone, so the next booking gets a NEW ref", async () => {
    const { ctx } = goReview();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 200 })));
    const sentRef = JSON.parse(sessionStorage.getItem(STATE_KEY)!).booking_ref || "";
    (ctx.shell.main.querySelector("#send-quote") as HTMLButtonElement).click();
    await flush();
    expect(ctx.shell.main.querySelector("h1")?.textContent).toBe("Request received");
    expect(sessionStorage.getItem("pendingBookingRef")).toBeNull();
    const shown = /PB-\d{8}-[A-Z0-9]{4}/.exec(ctx.shell.main.textContent ?? "")?.[0];
    expect(shown).toBeDefined();
    // a second booking for the same date: a fresh reference, not the one just sent
    const next = getOrCreateBookingRef("2099-01-01");
    expect(next).not.toBe(shown);
    void sentRef;
    vi.unstubAllGlobals();
  });

  it("a left-over terms tick from an earlier choice is never sent", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2098-06-01T15:00:00Z"));
    seedReview("school-play");
    const st = JSON.parse(sessionStorage.getItem(STATE_KEY)!);
    st.terms_accepted = "yes";
    sessionStorage.setItem(STATE_KEY, JSON.stringify(st));
    const fetchMock = vi.fn(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const ctx = ctxFor();
    renderBook(ctx);
    (ctx.shell.main.querySelector("#send-quote") as HTMLButtonElement).click();
    await flush();
    const body = new URLSearchParams((fetchMock.mock.calls as unknown as Array<[string, { body: string }]>)[0]![1].body);
    expect(body.get("terms_accepted") ?? "").toBe("");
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
    sessionStorage.setItem("lastBookingPackage", "engagement");
    const ctx = ctxFor();
    renderDepositReceived(ctx);
    expect(ctx.shell.main.textContent).toContain("Booking reference PB-20261221-K7Q3");
    expect(ctx.shell.main.textContent).toContain("Your balance of $560.00 is due on the");
    expect(sessionStorage.getItem("lastBookingRef")).toBeNull();
  });
  it("privacy has one h1 and h2 sections", () => {
    const ctx = ctxFor();
    renderPrivacy(ctx);
    expect(ctx.shell.main.querySelectorAll("h1").length).toBe(1);
    expect(ctx.shell.main.querySelectorAll("section h2").length).toBeGreaterThanOrEqual(6);
  });
});
