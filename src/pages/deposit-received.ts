// /booking/deposit-received. Stripe sends the client here after paying. We can't prove a payment (no webhook
// in v1), so the page shows only what this browser stored at submit time: a reference and a package. Never
// "Booked" (D-007): Daniella confirms the date by email.
import { COPY } from "../content/copy";
import { POLICY } from "../content/policy";
import { mountInstallPrompt } from "../components/install-prompt";
import { announce, append, h, liveRegion } from "../components/dom";
import { pageTitle, UI } from "../components/ui-text";
import { LAST_PACKAGE_KEY, LAST_REF_KEY, clearPendingBookingRef, readLastBooking } from "../lib/booking-ref";
import { formatUsd, quote } from "../lib/pricing";
import { BACKUP_GIVEN_KEY, forgetWizard } from "./book";
import type { PageContext } from "./context";

export function renderDepositReceived(ctx: PageContext): void {
  document.title = pageTitle(UI.deposit.h1);
  const booking = readLastBooking();
  const h1 = h("h1", { tabindex: "-1", id: "page-title" }, UI.deposit.h1);
  const content = h("div", { class: "stack" }, h1);

  if (!booking) {
    append(content, h("p", {}, UI.deposit.generic), h("a", { class: "btn btn--secondary", href: "/", "data-link": "" }, COPY.depositReceived.backHome));
  } else {
    const status = liveRegion();
    let balanceLine: string | null = null;
    let reminder: string | null = null;
    if (booking.packageId) {
      try {
        const q = quote(booking.packageId, booking.hours ?? undefined);
        balanceLine = COPY.depositReceived.body(formatUsd(q.balanceCents));
        if (booking.packageId === "event" && booking.hours) reminder = COPY.depositReceived.eventHoursReminder(booking.hours);
      } catch {
        balanceLine = null;
      }
    }
    const copy = h("button", { type: "button", class: "btn btn--secondary", "aria-label": UI.deposit.copyLabel }, UI.deposit.copy);
    copy.addEventListener("click", () => {
      void navigator.clipboard
        ?.writeText(booking.ref)
        .then(() => announce(status, UI.deposit.copied))
        .catch(() => undefined);
    });
    let backupGiven = false;
    try {
      backupGiven = window.sessionStorage.getItem(BACKUP_GIVEN_KEY) === "1";
    } catch {
      backupGiven = false;
    }
    append(
      content,
      h("p", {}, COPY.depositReceived.lead),
      balanceLine ? h("p", {}, balanceLine) : h("p", {}, UI.deposit.generic),
      reminder ? h("p", {}, reminder) : null,
      h("div", { class: "card stack stack--tight" }, h("p", { class: "reference" }, UI.deposit.referenceLine(booking.ref)), copy, status),
      h("section", { "aria-labelledby": "next-title" }, h("h2", { id: "next-title" }, COPY.depositReceived.whatNext), h("ol", {}, ...COPY.depositReceived.nextSteps.map((t) => h("li", {}, t)))),
      h("section", { "aria-labelledby": "policy-title" }, h("h2", { id: "policy-title" }, COPY.depositReceived.policyHeading), h("p", { class: "policy-note" }, POLICY.short)),
      backupGiven ? null : h("p", {}, UI.deposit.backupTip),
    );
  }

  const aside = h("aside", { "aria-label": "Install the app" });
  append(content, aside);
  append(ctx.shell.main, content);
  mountInstallPrompt(aside, {
    texts: {
      androidTitle: COPY.install.title,
      androidText: COPY.install.android,
      iosTitle: COPY.install.title,
      iosSteps: COPY.install.ios,
      dismiss: UI.deposit.dismissInstall,
    },
  });

  // The page has what it needs. Forget the booking data now (no email or phone is kept).
  clearPendingBookingRef();
  forgetWizard();
  try {
    window.sessionStorage.removeItem(LAST_REF_KEY);
    window.sessionStorage.removeItem(LAST_PACKAGE_KEY);
    window.sessionStorage.removeItem(BACKUP_GIVEN_KEY);
  } catch {
    // Nothing to clear.
  }
}
