import { describe, expect, it } from "vitest";
import {
  PAYMENT_LINKS,
  STRIPE_PAYMENT_LINK_ORIGIN,
  buildPaymentLinkUrl,
  hasPlaceholderPaymentLinks,
  paymentLinkUrl,
} from "../../src/content/payment-links";
import { PRICED_PACKAGE_IDS, type PricedPackageId } from "../../src/lib/pricing";

const REF = "PB-20261221-K7Q3";
const STRIPE_SAMPLE = "https://buy.stripe.com/test_eVa5nPg1j1wmfXq5kr"; // Stripe's own documentation sample

describe("PAYMENT_LINKS table", () => {
  it("has exactly one link per priced package, and none for School Plays", () => {
    expect(Object.keys(PAYMENT_LINKS).sort()).toEqual([...PRICED_PACKAGE_IDS].sort());
    expect(Object.keys(PAYMENT_LINKS)).toHaveLength(8);
    expect(Object.keys(PAYMENT_LINKS)).not.toContain("school-play");
  });

  it.each(PRICED_PACKAGE_IDS.map((id) => [id]))("%s is a Stripe test-mode link on buy.stripe.com", (id) => {
    const url = new URL(PAYMENT_LINKS[id]);
    expect(url.origin).toBe(STRIPE_PAYMENT_LINK_ORIGIN);
    expect(url.pathname).toMatch(/^\/test_[A-Za-z0-9_]+$/);
    expect(url.search).toBe("");
  });

  it("links are distinct (no package pays into another package's link)", () => {
    expect(new Set(Object.values(PAYMENT_LINKS)).size).toBe(PRICED_PACKAGE_IDS.length);
  });

  it("is frozen", () => {
    expect(Object.isFrozen(PAYMENT_LINKS)).toBe(true);
  });

  it("flags placeholders until the owner pastes the real links", () => {
    expect(hasPlaceholderPaymentLinks()).toBe(true); // TODO(owner): flips to false at launch
    expect(hasPlaceholderPaymentLinks({ a: STRIPE_SAMPLE })).toBe(false);
  });
});

describe("paymentLinkUrl", () => {
  it.each(PRICED_PACKAGE_IDS.map((id) => [id]))("%s: adds client_reference_id and prefilled_email", (id) => {
    const out = new URL(paymentLinkUrl(id, { bookingRef: REF, email: "test@example.com" }));
    expect(`${out.origin}${out.pathname}`).toBe(PAYMENT_LINKS[id]);
    expect([...out.searchParams.keys()]).toEqual(["client_reference_id", "prefilled_email"]);
    expect(out.searchParams.get("client_reference_id")).toBe(REF);
    expect(out.searchParams.get("prefilled_email")).toBe("test@example.com");
  });

  it("percent-encodes the email", () => {
    const out = paymentLinkUrl("engagement", { bookingRef: REF, email: "test+shoot@example.com" });
    expect(out).toContain("prefilled_email=test%2Bshoot%40example.com");
    expect(new URL(out).searchParams.get("prefilled_email")).toBe("test+shoot@example.com");
  });

  it("trims the email", () => {
    const out = paymentLinkUrl("headshots", { bookingRef: REF, email: "  test@example.com " });
    expect(new URL(out).searchParams.get("prefilled_email")).toBe("test@example.com");
  });

  it.each([undefined, "", "not-an-email", "a b@example.com", `${"x".repeat(250)}@example.com`])(
    "omits prefilled_email when it is %j (Stripe would ignore it anyway)",
    (email) => {
      const out = new URL(paymentLinkUrl("kids-birthday", { bookingRef: REF, ...(email === undefined ? {} : { email }) }));
      expect(out.searchParams.has("prefilled_email")).toBe(false);
      expect(out.searchParams.get("client_reference_id")).toBe(REF);
    },
  );

  it.each([
    "",
    "Alex Example",
    "test@example.com",
    "PB-20261221-K7Q3&prefilled_email=x",
    "PB 20261221",
    "PB-20261221-K7Q3\n",
    "ref/../x",
    "x".repeat(201),
  ])("rejects client_reference_id %j (letters, digits, - and _ only, max 200)", (bad) => {
    expect(() => paymentLinkUrl("engagement", { bookingRef: bad, email: "test@example.com" })).toThrow(/Booking reference/);
  });

  it("accepts a 200-character reference (Stripe's limit)", () => {
    const ref = "A".repeat(200);
    expect(new URL(paymentLinkUrl("engagement", { bookingRef: ref })).searchParams.get("client_reference_id")).toBe(ref);
  });

  it("Standard and Rush headshots never share a link", () => {
    const std = paymentLinkUrl("headshots", { bookingRef: REF });
    const rush = paymentLinkUrl("headshots-rush", { bookingRef: REF });
    expect(new URL(std).pathname).not.toBe(new URL(rush).pathname);
    expect(PAYMENT_LINKS.headshots).not.toBe(PAYMENT_LINKS["headshots-rush"]);
  });

  it("School Plays has no Payment Link: paymentLinkUrl throws", () => {
    expect(() => paymentLinkUrl("school-play" as PricedPackageId, { bookingRef: REF })).toThrow(/No Payment Link/);
  });

  it.each(["wedding", "mini", "portrait", "couples", "family", "event", "__proto__", "toString", "constructor"])("rejects unknown package %j", (pkg) => {
    expect(() => paymentLinkUrl(pkg as PricedPackageId, { bookingRef: REF })).toThrow(/No Payment Link/);
  });
});

describe("buildPaymentLinkUrl origin checks", () => {
  it("accepts a real-shaped Stripe link and drops any query or hash on the base", () => {
    const out = buildPaymentLinkUrl(`${STRIPE_SAMPLE}?prefilled_email=evil%40example.com&client_reference_id=X#frag`, {
      bookingRef: REF,
      email: "test@example.com",
    });
    expect(out).toBe(`${STRIPE_SAMPLE}?client_reference_id=${REF}&prefilled_email=test%40example.com`);
  });

  it("accepts a live-mode link", () => {
    expect(buildPaymentLinkUrl("https://buy.stripe.com/eVa5nPg1j1wmfXq5kr", { bookingRef: REF })).toBe(
      `https://buy.stripe.com/eVa5nPg1j1wmfXq5kr?client_reference_id=${REF}`,
    );
  });

  it.each([
    "http://buy.stripe.com/test_abc", // not https
    "https://buy.stripe.com.evil.example/test_abc", // look-alike host
    "https://evil.example/test_abc",
    "https://checkout.stripe.com/test_abc", // other Stripe host
    "https://buy.stripe.com:8443/test_abc", // other port
    "https://user:pw@buy.stripe.com/test_abc", // credentials
    "https://buy.stripe.com@evil.example/test_abc", // userinfo trick
    "https://buy.stripe.com/", // no link id
    "https://buy.stripe.com/a/b", // extra path segment
    "https://buy.stripe.com/test_abc%2Fx", // encoded slash
    "https://buy.stripe.com/test_abc/", // trailing slash
    "javascript:alert(1)",
    "//buy.stripe.com/test_abc", // relative
    "not a url",
    "",
  ])("rejects base %j", (base) => {
    expect(() => buildPaymentLinkUrl(base, { bookingRef: REF })).toThrow(/Not a Stripe Payment Link/);
  });

  it("checks the reference before touching the base", () => {
    expect(() => buildPaymentLinkUrl("https://evil.example/", { bookingRef: "Alex Example" })).toThrow(/Booking reference/);
  });
});
