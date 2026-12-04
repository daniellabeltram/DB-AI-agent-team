// @vitest-environment happy-dom
// The "Send your saved request now?" banner offers Pay only for a priced package whose saved deposit is
// exactly today's deposit (security note N-2), and never for School Plays. Synthetic drafts only.
import { beforeEach, describe, expect, it, vi } from "vitest";

const drafts: Array<{ id: string; createdAt: number; fields: Record<string, string> }> = [];
vi.mock("../../src/offline/draft-queue", () => ({
  RETRY_PROMPT: "Send your saved request now?",
  countDrafts: async () => drafts.length,
  listDrafts: async () => [...drafts],
  deleteDraft: async () => undefined,
  promptToSendSavedDrafts: async (ask: (m: string, n: number) => Promise<boolean>) => ((await ask("", drafts.length)) ? { sent: 1, failed: 0 } : null),
}));

import { mountResendBanner } from "../../src/components/resend-banner";

const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

async function sendSaved(fields: Record<string, string>): Promise<HTMLElement> {
  drafts.length = 0;
  drafts.push({ id: fields["booking_ref"] ?? "x", createdAt: 1, fields });
  const host = document.createElement("div");
  document.body.replaceChildren(host);
  const banner = mountResendBanner(host);
  banner.setActive(true);
  await flush();
  const sendNow = [...host.querySelectorAll("button")].find((b) => b.textContent === "Send now");
  expect(sendNow, "the Send now button").toBeDefined();
  sendNow!.click();
  await flush();
  return host;
}

const base = { "form-name": "booking", booking_ref: "PB-20261221-K7Q3", email: "test@example.com" };
const payButton = (host: HTMLElement): HTMLButtonElement | undefined => [...host.querySelectorAll("button")].find((b) => /^Pay /.test(b.textContent ?? ""));

beforeEach(() => {
  drafts.length = 0;
  document.body.replaceChildren();
});

describe("resend banner Pay offer", () => {
  it.each([
    ["headshots", "4000", "Pay $40.00 deposit with Stripe"],
    ["headshots-rush", "5000", "Pay $50.00 deposit with Stripe"],
    ["engagement", "14000", "Pay $140.00 deposit with Stripe"],
    ["real-estate", "5000", "Pay $50.00 deposit with Stripe"],
  ])("%s with a matching deposit (%s) offers Pay", async (pkg, deposit, label) => {
    const host = await sendSaved({ ...base, package: pkg, deposit_cents: deposit });
    expect(payButton(host)?.textContent).toBe(label);
    expect(host.textContent).toContain("Request sent. Pay your");
  });

  it.each([
    ["headshots", "9000"], // a stale deposit from an old price list
    ["headshots", "5000"], // Rush's deposit on a Standard draft
    ["headshots-rush", "4000"], // Standard's deposit on a Rush draft
    ["engagement", "21000"], // the old 30% amount
    ["engagement", "0"],
    ["engagement", "abc"],
    ["engagement", ""],
  ])("%s with a stale or wrong deposit (%s) gets no Pay button", async (pkg, deposit) => {
    const host = await sendSaved({ ...base, package: pkg, deposit_cents: deposit });
    expect(payButton(host)).toBeUndefined();
    expect(host.querySelector(".banner")).toBeNull();
  });

  it("School Plays (blank amounts) never offers Pay", async () => {
    const host = await sendSaved({ ...base, package: "school-play", deposit_cents: "", total_cents: "", balance_cents: "", terms_accepted: "" });
    expect(payButton(host)).toBeUndefined();
  });

  it("School Plays with a deposit smuggled into the draft still never offers Pay", async () => {
    const host = await sendSaved({ ...base, package: "school-play", deposit_cents: "4000" });
    expect(payButton(host)).toBeUndefined();
  });

  it.each(["family", "event", "mini", "wedding"])("a draft for the removed package %s never offers Pay", async (pkg) => {
    const host = await sendSaved({ ...base, package: pkg, deposit_cents: "11250" });
    expect(payButton(host)).toBeUndefined();
  });
});
