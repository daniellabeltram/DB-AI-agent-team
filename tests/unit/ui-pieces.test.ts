// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyQuery, defaultState, errorText, notesWithTime, quoteFor, validateSteps, wireValues, ensureBookingRef } from "../../src/components/booking-state";
import { createField, createRadioGroup } from "../../src/components/field";
import { createErrorSummary } from "../../src/components/error-summary";
import { scoreBadge } from "../../src/components/score-badge";
import { agoText, clockFromLocal, minusMinutes, packageName } from "../../src/components/ui-text";
import { createGoldenHourCard, resultSentence } from "../../src/components/golden-hour-card";
import { toFormBody, makeBookingSchema } from "../../src/lib/booking-schema";

const NOW = new Date("2026-12-01T15:00:00Z");

function filled() {
  const s = defaultState();
  Object.assign(s, {
    package: "engagement", preferred_date: "2026-12-21", time_of_day: "evening", location: "wellington",
    name: "Test Client", email: "test@example.com", consent: "yes", terms_accepted: "yes",
  });
  return s;
}

beforeEach(() => document.body.replaceChildren());

describe("text helpers", () => {
  it("formats clocks and arrive-by from local strings", () => {
    expect(clockFromLocal("2026-12-21T17:01")).toBe("5:01 PM");
    expect(clockFromLocal("2026-12-21T00:05")).toBe("12:05 AM");
    expect(clockFromLocal(minusMinutes("2026-12-21T17:01", 15))).toBe("4:46 PM");
    expect(agoText(5 * 60_000)).toBe("5 minutes");
    expect(agoText(2 * 3_600_000)).toBe("2 hours");
  });
  it("names a session card as Wren specifies", () => {
    expect(packageName("engagement")).toBe("Engagement Photoshoot, 2 hours, $700");
    expect(packageName("headshots")).toBe("Professional Headshots, 1 hour, $200 or $250 rush");
    expect(packageName("school-play")).toBe("School Plays, 2 hours, Price depends on your package");
  });
  it("never uses the words Booked or Confirmed in UI text", async () => {
    const mod = await import("../../src/components/ui-text");
    expect(JSON.stringify(mod.UI)).not.toMatch(/\b(Booked|Confirmed)\b/);
  });
});

describe("booking state", () => {
  it("prefills from the query and drops out-of-range dates silently", () => {
    const ok = applyQuery(defaultState(), new URLSearchParams("package=engagement&location=wellington&date=2026-12-21"), NOW);
    expect(ok).toMatchObject({ package: "engagement", location: "wellington", preferred_date: "2026-12-21" });
    const bad = applyQuery(defaultState(), new URLSearchParams("package=nope&location=x&date=2020-01-01"), NOW);
    expect(bad).toMatchObject({ package: "", location: "", preferred_date: "" });
    // removed packages from old emailed links fall back to "Choose a session"
    for (const old of ["mini", "portrait", "couples", "event"]) {
      expect(applyQuery(defaultState(), new URLSearchParams(`package=${old}`), NOW).package).toBe("");
    }
    expect(applyQuery(defaultState(), new URLSearchParams("package=headshots-rush"), NOW).package).toBe("headshots-rush");
    expect(applyQuery(defaultState(), new URLSearchParams("package=school-play"), NOW).package).toBe("school-play");
  });
  it("uses Florida tomorrow as the earliest date (11:30 PM Pacific is already tomorrow in Florida)", () => {
    const late = new Date("2026-12-01T07:30:00Z"); // 11:30 PM Nov 30 Pacific, 2:30 AM Dec 1 Florida
    const s = { ...filled(), preferred_date: "2026-12-01" };
    expect(validateSteps(s, [2], { now: late })["preferred_date"]).toBe("preferred_date.out_of_range");
    expect(validateSteps({ ...s, preferred_date: "2026-12-02" }, [2], { now: late })["preferred_date"]).toBeUndefined();
  });
  it("a full valid state passes the shared schema and the body has form-name and an empty bot-field", () => {
    const s = filled();
    ensureBookingRef(s, NOW);
    expect(validateSteps(s, [1, 2, 3, 4, 5], { now: NOW })).toEqual({});
    const parsed = makeBookingSchema(() => NOW).safeParse(wireValues(s));
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      const body = new URLSearchParams(toFormBody("booking", parsed.data));
      expect(body.get("form-name")).toBe("booking");
      expect(body.get("bot-field")).toBe("");
      expect(body.get("total_cents")).toBe("70000");
      expect(body.get("deposit_cents")).toBe("14000");
      expect(body.get("balance_cents")).toBe("56000");
      expect(body.get("event_hours")).toBeNull();
    }
  });
  it("keeps the booking ref stable when the date changes", () => {
    const s = filled();
    const ref = ensureBookingRef(s, NOW);
    s.preferred_date = "2026-12-22";
    expect(ensureBookingRef(s, NOW)).toBe(ref);
  });
  it.each([
    ["headshots", 20000, 4000, 16000],
    ["headshots-rush", 25000, 5000, 20000],
    ["engagement", 70000, 14000, 56000],
    ["graduation", 55000, 11000, 44000],
    ["adult-birthday", 75000, 15000, 60000],
    ["family", 45000, 9000, 36000],
    ["baby-toddler", 35000, 7000, 28000],
    ["kids-birthday", 50000, 10000, 40000],
    ["real-estate", 25000, 5000, 20000],
  ])("%s: the wizard's quote and wire amounts are %i / %i / %i cents", (id, t, d, b) => {
    const s = { ...filled(), package: id };
    expect(quoteFor(s)).toMatchObject({ totalCents: t, depositCents: d, balanceCents: b });
    ensureBookingRef(s, NOW);
    const w = wireValues(s);
    expect([w["total_cents"], w["deposit_cents"], w["balance_cents"]]).toEqual([String(t), String(d), String(b)]);
    expect(w["event_hours"]).toBe("");
    expect(validateSteps(s, [1, 2, 3, 4, 5], { now: NOW })).toEqual({});
  });
  it("School Plays: no quote, empty wire amounts and terms (even if a tick was left over), and it validates without the terms box", () => {
    const s = { ...filled(), package: "school-play", terms_accepted: "yes" };
    expect(quoteFor(s)).toBeNull();
    ensureBookingRef(s, NOW);
    const w = wireValues(s);
    for (const f of ["total_cents", "deposit_cents", "balance_cents", "terms_accepted", "event_hours"]) expect(w[f], f).toBe("");
    expect(w["subject"]).toMatch(/^Quote request PB-/);
    expect(validateSteps({ ...s, terms_accepted: "" }, [1, 2, 3, 4, 5], { now: NOW })).toEqual({});
  });
  it("a priced package still needs the terms box; there is no per-package people cap; phone is required for phone contact", () => {
    const s = { ...filled(), adults: "5", children: "2", contact_method: "phone", terms_accepted: "" };
    const errors = validateSteps(s, [4, 5], { now: NOW });
    expect(errors["adults"]).toBeUndefined();
    expect(errors["phone"]).toBe("phone.required");
    expect(errors["terms_accepted"]).toBe("terms_accepted.required");
  });
  it("puts a specific start time at the start of notes", () => {
    const s = { ...filled(), time_of_day: "specific", specific_time: "17:30", notes: "Hello" };
    expect(notesWithTime(s)).toBe("Preferred time: 5:30 PM. Hello");
    expect(validateSteps({ ...s, specific_time: "" }, [2], { now: NOW })["specific_time"]).toBe("specific_time.required");
  });
  it("maps every error to client words, never a raw key", () => {
    for (const key of ["email.required", "email.invalid", "terms_accepted.required", "consent.required", "preferred_date.out_of_range"]) {
      expect(errorText(key, NOW)).not.toMatch(/^[a-z_]+\.[a-z_]+$/);
    }
  });
});

describe("field and error summary", () => {
  it("ties the inline error to the control and labels it (required)", () => {
    const f = createField({ name: "email", label: "Email", need: "required", hint: "Reply here" });
    document.body.append(f.root);
    expect(f.root.querySelector("label")?.textContent).toContain("(required)");
    f.setError("Please add an email so Daniella can reply.");
    const id = f.control.getAttribute("aria-describedby") ?? "";
    expect(f.control.getAttribute("aria-invalid")).toBe("true");
    expect(id.split(" ").some((i) => document.getElementById(i)?.classList.contains("inline-error"))).toBe(true);
    f.setError(null);
    expect(f.control.hasAttribute("aria-invalid")).toBe(false);
  });
  it("radio group is a fieldset with a legend", () => {
    const g = createRadioGroup({ name: "x", legend: "Pick", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], value: "b", onChange: () => undefined });
    expect(g.root.tagName).toBe("FIELDSET");
    expect(g.inputs[1]?.checked).toBe(true);
  });
  it("error summary counts and focuses the field from its link", () => {
    const f = createField({ name: "name", label: "Name" });
    document.body.append(f.root);
    const s = createErrorSummary([{ targetId: f.control.id, label: "Name", message: "Please add your name." }]);
    document.body.append(s);
    expect(s.getAttribute("tabindex")).toBe("-1");
    expect(s.querySelector("h2")?.textContent).toBe("Please fix 1 thing");
    s.querySelector("a")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(f.control);
  });
});

describe("ScoreBadge", () => {
  it("shows label and number as text, not color alone", () => {
    const b = scoreBadge(86, "Great");
    expect(b.textContent).toBe("Great86/100");
    expect(b.className).toContain("score-badge--great");
  });
});

describe("GoldenHourCard", () => {
  const forecast = {
    location: "wellington", date: "2026-12-05",
    sun: { sunrise: "2026-12-05T06:55", sunset: "2026-12-05T17:34", goldenStart: "2026-12-05T17:03", goldenEnd: "2026-12-05T17:52", blueEnd: "2026-12-05T18:15", azimuthSunset: 244 },
    hourly: [], score: { value: 86, label: "Great", reasons: ["Light breeze"] },
    confidence: { level: "high", note: "x" },
    attribution: { text: "t", url: "u", license: "CC BY 4.0", licenseUrl: "l", commercialPlan: false },
  };
  it("announces one sentence and shows badge, arrive-by and attribution", async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(forecast), { status: 200, headers: { "content-type": "application/json" } }));
    const scores: Array<number | null> = [];
    const card = createGoldenHourCard({ fetchFn: fetchFn as unknown as typeof fetch, now: () => new Date("2026-12-01T15:00:00Z"), onScore: (s) => scores.push(s) });
    document.body.append(card.root);
    card.update("wellington", "2026-12-05");
    card.update("wellington", "2026-12-05");
    await vi.advanceTimersByTimeAsync(350);
    expect(fetchFn).toHaveBeenCalledTimes(1); // debounced to one request
    expect(card.root.querySelector(".score-badge")?.textContent).toBe("Great86/100");
    expect(card.root.textContent).toContain("Arrive by 4:48 PM");
    expect(card.root.textContent).toContain("Weather data by Open-Meteo.com");
    expect(card.root.querySelector('[role="status"]')?.textContent).toBe("Wellington, Sat, Dec 5: Great light expected. Golden hour 5:03 PM to 5:52 PM. Score 86 of 100.");
    expect(scores.at(-1)).toBe(86);
    vi.useRealTimers();
  });
  it("on a failed call still shows golden-hour times and a retry button", async () => {
    vi.useFakeTimers();
    const card = createGoldenHourCard({ fetchFn: (async () => { throw new Error("net"); }) as unknown as typeof fetch, now: () => new Date("2026-12-01T15:00:00Z") });
    document.body.append(card.root);
    card.update("boynton-beach", "2026-12-05");
    await vi.advanceTimersByTimeAsync(350);
    expect(card.root.textContent).toContain("We couldn't load the forecast. Golden-hour times are still shown.");
    expect(card.root.textContent).toContain("Golden hour");
    expect(card.root.querySelector("button")?.textContent).toBe("Try again");
    expect(card.root.querySelector(".score-badge")).toBeNull();
    vi.useRealTimers();
  });
  it("beyond 15 days: times plus the no-forecast note, no request, no badge", async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn();
    const card = createGoldenHourCard({ fetchFn: fetchFn as unknown as typeof fetch, now: () => new Date("2026-12-01T15:00:00Z") });
    document.body.append(card.root);
    card.update("boynton-beach", "2027-03-01");
    await vi.advanceTimersByTimeAsync(350);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(card.root.textContent).toContain("The forecast opens 16 days before your date.");
    expect(card.root.querySelector(".score-badge")).toBeNull();
    vi.useRealTimers();
  });
  it("resultSentence works without a score", () => {
    expect(resultSentence("Boynton Beach", "2026-12-21", forecast.sun, null)).toBe("Boynton Beach, Mon, Dec 21: Golden hour 5:03 PM to 5:52 PM.");
  });
});
