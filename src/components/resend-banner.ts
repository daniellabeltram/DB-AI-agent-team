// "Send your saved request now?" (O7-O10). A labelled, non-modal banner shown on Home and Book when a
// saved request exists and the app is online. Focus is never stolen. Uses promptToSendSavedDrafts.
import { COPY } from "../content/copy";
import { paymentLinkUrl } from "../content/payment-links";
import { formatUsd, isPricedPackageId, quote } from "../lib/pricing";
import { rememberSubmittedBookingRef } from "../lib/booking-ref";
import { countDrafts, deleteDraft, listDrafts, promptToSendSavedDrafts, RETRY_PROMPT, type Draft } from "../offline/draft-queue";
import { isOnline, onConnectivityChange } from "./connectivity";
import { append, clear, h, liveRegion, announce } from "./dom";
import { UI } from "./ui-text";

export interface ResendHandle {
  /** Call on every route change. The banner shows only where `active` is true. */
  setActive(active: boolean): void;
  destroy(): void;
}

export function mountResendBanner(container: HTMLElement): ResendHandle {
  const region = h("div", { class: "resend" });
  const status = liveRegion();
  append(container, region, status);
  let active = false;
  let hiddenThisVisit = false;
  let checking = false;
  let destroyed = false;
  let latest: Draft | null = null;
  /** Resolves the pending "Send your saved request now?" question (false when we leave the page). */
  let pending: ((answer: boolean) => void) | null = null;

  const hide = (): void => clear(region);

  const button = (label: string, cls: string, onClick: () => void): HTMLButtonElement => {
    const b = h("button", { type: "button", class: `btn ${cls}` }, label);
    b.addEventListener("click", onClick);
    return b;
  };

  const payNotice = (draft: Draft): void => {
    const f = draft.fields;
    const pkg = f["package"];
    // A saved School Plays request has no deposit (deposit_cents is blank), so it never offers Pay.
    const deposit = f["deposit_cents"] ? Number(f["deposit_cents"]) : NaN;
    const ref = f["booking_ref"];
    clear(region);
    // Offer Pay only when the saved deposit equals today's price list, and show that amount (security note N-2).
    if (!isPricedPackageId(pkg) || !ref || !Number.isFinite(deposit) || deposit !== quote(pkg).depositCents) {
      announce(status, UI.resend.sentNoPay);
      return;
    }
    const label = COPY.wizard.steps.review.payButton(formatUsd(deposit));
    const pay = button(label, "btn--primary", () => {
      try {
        rememberSubmittedBookingRef(ref, undefined, { packageId: pkg });
        // The link holds the email. It is used once here and never logged or stored.
        location.assign(paymentLinkUrl(pkg, { bookingRef: ref, email: f["email"] ?? "" }));
      } catch {
        announce(status, COPY.wizard.steps.review.errors.linkMissing);
      }
    });
    append(region, h("section", { class: "banner banner--info", "aria-label": UI.resend.label }, h("p", { class: "banner__title" }, UI.resend.sentPay(formatUsd(deposit))), pay));
    announce(status, UI.resend.sentPay(formatUsd(deposit)));
  };

  const confirmDelete = (opener: HTMLElement): void => {
    clear(region);
    const del = button(UI.resend.confirmYes, "btn--primary", () => {
      void (async () => {
        for (const d of await listDrafts()) await deleteDraft(d.id);
        hide();
        announce(status, UI.resend.deleted);
      })();
    });
    const cancel = button(UI.resend.cancel, "btn--secondary", () => {
      hide();
      void check();
    });
    append(region, h("section", { class: "banner banner--info", role: "group", "aria-label": UI.resend.label }, h("p", { class: "banner__title" }, UI.resend.confirmDelete), h("div", { class: "resend__actions" }, del, cancel)));
    void opener;
  };

  const ask = (_message: string, _count: number): Promise<boolean> =>
    new Promise<boolean>((resolveRaw) => {
      const resolve = (answer: boolean): void => {
        pending = null;
        resolveRaw(answer);
      };
      pending = resolve;
      clear(region);
      const sendNow = button(UI.resend.sendNow, "btn--primary", () => {
        void (async () => {
          const drafts = await listDrafts();
          latest = drafts[drafts.length - 1] ?? null;
          hide();
          resolve(true);
        })();
      });
      const notNow = button(UI.resend.notNow, "btn--secondary", () => {
        hiddenThisVisit = true;
        hide();
        resolve(false);
      });
      const del = button(UI.resend.delete, "btn--secondary", () => {
        confirmDelete(del);
        resolve(false);
      });
      append(
        region,
        h("section", { class: "banner banner--info", "aria-label": UI.resend.label }, h("p", { class: "banner__title" }, RETRY_PROMPT), h("div", { class: "resend__actions" }, sendNow, notNow, del)),
      );
      announce(status, RETRY_PROMPT);
    });

  const check = async (): Promise<void> => {
    if (checking || destroyed || !active || hiddenThisVisit || !isOnline()) return;
    checking = true;
    try {
      if ((await countDrafts()) === 0) return;
      const result = await promptToSendSavedDrafts(ask);
      if (!result) return;
      if (result.sent > 0 && latest) payNotice(latest);
      else if (result.failed > 0) announce(status, UI.resend.sendFailed);
    } catch {
      // IndexedDB can be unavailable (private mode). Nothing to offer then.
    } finally {
      checking = false;
    }
  };

  const off = onConnectivityChange((online) => {
    if (online) void check();
    else if (!latest) hide();
  });

  return {
    setActive(next) {
      active = next;
      if (!active) {
        pending?.(false);
        hide();
      }
      else void check();
    },
    destroy() {
      destroyed = true;
      pending?.(false);
      off();
      hide();
    },
  };
}
