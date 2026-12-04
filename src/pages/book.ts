// The booking wizard (Stage 1): five steps in one <form>, then POST / (Netlify Forms), then Stripe.
// D-002 request stored in Netlify Forms. D-007 deposit through a Payment Link, only after a 2xx.
// School Plays (PC-3) is a quote request: the same steps and the same POST, but no price, no terms, no Stripe.
import { COPY, LOCATION_COPY } from "../content/copy";
import { paymentLinkUrl } from "../content/payment-links";
import { PACKAGES, PACKAGE_CARD_IDS, POLICY, QUOTE_REQUEST, WEATHER_MOVE } from "../content/policy";
import { isOnline, onConnectivityChange } from "../components/connectivity";
import { announce, append, clear, h, liveRegion } from "../components/dom";
import { createErrorSummary, type SummaryItem } from "../components/error-summary";
import { createCheckbox, createField, createRadioGroup, createStepper, type Field } from "../components/field";
import { createGoldenHourCard } from "../components/golden-hour-card";
import {
  TOTAL_STEPS,
  applyQuery,
  clearState,
  defaultTimeOfDay,
  ensureBookingRef,
  errorText,
  isQuoteRequest,
  loadState,
  packageOf,
  quoteFor,
  saveState,
  stepOfField,
  validateSteps,
  wireValues,
  type WizardState,
} from "../components/booking-state";
import { CONTACT_EMAIL, cardPriceLine, clockFromTimeInput, dateLabelLong, packageName, pageTitle, UI } from "../components/ui-text";
import { bookingDateBounds, makeBookingSchema, toFormBody } from "../lib/booking-schema";
import { clearPendingBookingRef, rememberSubmittedBookingRef } from "../lib/booking-ref";
import { formatUsd, isPricedPackageId } from "../lib/pricing";
import { LOCATION_IDS, type LocationId } from "../lib/locations";
import { registerBackgroundSync, saveDraft } from "../offline/draft-queue";
import type { PageContext, PageHandle } from "./context";

/** Field name -> words for the error summary. */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  package: "Session",
  preferred_date: "Preferred date",
  backup_date: "Backup date",
  time_of_day: "Time of day",
  specific_time: "Start time",
  location: "Location",
  adults: "Adults",
  children: "Children",
  pets: "Pets",
  name: "Your name",
  name_pronunciation: "How to say your name",
  email: "Email",
  phone: "Phone",
  contact_method: "Best way to reach you",
  purpose: "What the photos are for",
  notes: "Notes",
  consent: "Privacy",
  terms_accepted: "Deposit terms",
};

interface Target {
  focusId: string;
  setError(message: string | null): void;
}

interface StepView {
  node: HTMLElement;
  targets: Map<string, Target>;
}

const STEP_TITLES = [UI.steps.session, UI.steps.when, UI.steps.where, UI.steps.who, UI.steps.review] as const;

export function renderBook(ctx: PageContext): PageHandle {
  const main = ctx.shell.main;
  const now = (): Date => new Date();
  let state: WizardState = applyQuery(loadState(), ctx.query, now());
  const histStep = (history.state as { step?: unknown } | null)?.step;
  if (typeof histStep === "number" && histStep >= 1 && histStep <= TOTAL_STEPS) state.step = histStep;
  // A query arriving from the planner or home page starts the wizard at step 1 with those answers filled in.
  if (ctx.query.size > 0 && typeof histStep !== "number") state.step = 1;
  saveState(state);
  history.replaceState({ step: state.step }, "", "/book");

  let view: StepView | null = null;
  let summaryHost: HTMLElement | null = null;
  let showingErrors = false;
  let returnToReview = false;
  let sending = false;
  let failures = 0;
  let destroyed = false;
  /** True once a quote request was sent and the confirmation replaced the form. */
  let finished = false;
  let card: ReturnType<typeof createGoldenHourCard> | null = null;
  let stopConnectivity: (() => void) | null = null;
  let payBarObserver: ResizeObserver | null = null;
  let lastReviewTotal: number | null = null;
  /** Step 5 registers these so connectivity and resize events can reach the live Pay bar. */
  const hooks: { fit: (() => void) | null; online: ((online: boolean, announceChange: boolean) => void) | null } = { fit: null, online: null };

  const status = liveRegion();
  const form = h("form", { class: "wizard stack", novalidate: "", autocomplete: "on" });
  const stepHost = h("div", { class: "stack" });
  const offlineRegion = h("div", { role: "status", "aria-live": "polite", class: "wizard__offline" });
  append(form, offlineRegion, stepHost);
  clear(main);
  append(main, form, status);
  append(main, h("p", { class: "text-secondary text-footnote" }, "I usually reply within 24 hours."));

  const save = (): void => saveState(state);
  const set = <K extends keyof WizardState>(key: K, value: WizardState[K]): void => {
    state[key] = value;
    save();
  };

  /* ---------------- errors ---------------- */

  const applyErrors = (errors: Record<string, string>, focus: boolean): void => {
    if (!view || !summaryHost) return;
    const items: SummaryItem[] = [];
    for (const [name, target] of view.targets) {
      const key = errors[name];
      target.setError(key ? errorText(key, now()) : null);
    }
    for (const [name, key] of Object.entries(errors)) {
      const target = view.targets.get(name);
      const message = errorText(key, now());
      const label = FIELD_LABELS[name] ?? name;
      if (target) items.push({ targetId: target.focusId, label, message });
      else {
        const step = stepOfField(name);
        items.push({ targetId: null, label, message, onSelect: () => goToStep(step, { returnToReview: true }) });
      }
    }
    clear(summaryHost);
    if (items.length > 0) {
      const summary = createErrorSummary(items);
      summaryHost.appendChild(summary);
      if (focus) summary.focus();
    }
  };

  const revalidate = (): void => {
    if (showingErrors) applyErrors(validateSteps(state, state.step === 5 ? [1, 2, 3, 4, 5] : [state.step], { now: now() }), false);
  };

  /* ---------------- step 1: session ---------------- */

  const stepSession = (): StepView => {
    const targets = new Map<string, Target>();
    const group = h("fieldset", { class: "choice-group", id: "g-package" }, h("legend", { class: "choice-group__legend" }, UI.chooseSession));
    const radios: HTMLInputElement[] = [];
    // Headshots offers Standard or Rush inside its card (Rush has no card of its own). `headshots_delivery` is
    // not a form field: it only sets `package` to headshots or headshots-rush, and wireValues sends `package` alone.
    const deliveryStatus = liveRegion();
    const introHost = h("div", {});
    let headshotsLabel: HTMLElement | null = null;
    let deliveryGroup: HTMLElement | null = null;
    const onHeadshots = (): boolean => state.package === "headshots" || state.package === "headshots-rush";
    const renderDelivery = (announceShown: boolean): void => {
      deliveryGroup?.remove();
      deliveryGroup = null;
      if (!onHeadshots() || !headshotsLabel) return;
      const current = state.package === "headshots-rush" ? "headshots-rush" : "headshots";
      const hint = h("p", { class: "text-secondary text-footnote", id: "headshots-delivery-hint" }, UI.delivery.hint(current));
      const delivery = createRadioGroup({
        name: "headshots_delivery",
        legend: UI.delivery.legend,
        options: [
          { value: "headshots", label: UI.delivery.standard },
          { value: "headshots-rush", label: UI.delivery.rush },
        ],
        value: current,
        itemClass: "segmented",
        className: "choice-group",
        onChange: (v) => {
          const id = v === "headshots-rush" ? "headshots-rush" : "headshots";
          set("package", id);
          hint.textContent = UI.delivery.hint(id);
          announce(deliveryStatus, UI.delivery.changed(id === "headshots-rush" ? "Rush" : "Standard", hint.textContent));
          revalidate();
        },
      });
      const [standard, rush] = delivery.inputs;
      if (standard) standard.id = "headshots-delivery-standard";
      if (rush) rush.id = "headshots-delivery-rush";
      delivery.root.setAttribute("aria-describedby", hint.id);
      delivery.root.appendChild(hint);
      headshotsLabel.after(delivery.root);
      deliveryGroup = delivery.root;
      if (announceShown) announce(deliveryStatus, UI.delivery.shown(current === "headshots-rush" ? "Rush" : "Standard"));
    };
    const renderIntro = (): void => {
      clear(introHost);
      if (isQuoteRequest(state)) append(introHost, h("p", { class: "text-secondary" }, QUOTE_REQUEST.intro));
    };
    for (const id of PACKAGE_CARD_IDS) {
      const p = PACKAGES[id];
      const input = h("input", { type: "radio", id: `package-${id}`, name: "package", value: id, class: "choice-card__input", "aria-label": packageName(id) });
      input.checked = state.package === id || (id === "headshots" && state.package === "headshots-rush");
      input.addEventListener("change", () => {
        if (!input.checked) return;
        // Step 2 picks the default time of day again unless the client chose one for the old package.
        if (state.time_of_day === defaultTimeOfDay(state.package)) set("time_of_day", "");
        // Choosing the Headshots card again keeps Rush if it was already chosen.
        set("package", id === "headshots" && state.package === "headshots-rush" ? "headshots-rush" : id);
        renderDelivery(id === "headshots");
        renderIntro();
        revalidate();
      });
      radios.push(input);
      const label = h(
        "label",
        { class: "choice-card" },
        input,
        h("span", { class: "choice-card__body" }, h("span", { class: "choice-card__title" }, p.name), h("span", { class: "choice-card__price" }, cardPriceLine(id)), h("span", { class: "choice-card__meta" }, p.length), h("span", { class: "choice-card__meta" }, p.note)),
      );
      if (id === "headshots") headshotsLabel = label;
      append(group, label);
    }
    let packageError: HTMLElement | null = null;
    targets.set("package", {
      focusId: radios[0]?.id ?? "package-headshots",
      setError(message) {
        packageError?.remove();
        packageError = null;
        if (message) {
          packageError = h("p", { class: "inline-error", id: "package-error" }, message);
          group.appendChild(packageError);
          group.setAttribute("aria-describedby", "package-error");
        } else group.removeAttribute("aria-describedby");
      },
    });
    renderDelivery(false);
    renderIntro();
    return { node: h("div", { class: "stack" }, h("p", { class: "text-secondary" }, COPY.wizard.steps.session.help), group, introHost, deliveryStatus), targets };
  };

  /* ---------------- step 2: when ---------------- */

  const stepWhen = (): StepView => {
    const targets = new Map<string, Target>();
    if (state.time_of_day === "") set("time_of_day", defaultTimeOfDay(state.package));
    const { min, max } = bookingDateBounds(now());
    const dateRangeCheck = (name: "preferred_date" | "backup_date", f: Field): void => {
      const errors = validateSteps(state, [2]);
      const key = errors[name];
      f.setError(key && key !== `${name}.required` ? errorText(key, now()) : null);
    };
    const preferred = createField({
      name: "preferred_date",
      label: UI.datePreferred,
      need: "required",
      type: "date",
      min,
      max,
      value: state.preferred_date,
      onInput: (v) => {
        set("preferred_date", v);
        revalidate();
      },
    });
    preferred.control.addEventListener("change", () => dateRangeCheck("preferred_date", preferred));
    const backup = createField({
      name: "backup_date",
      label: UI.dateBackup,
      need: "optional",
      type: "date",
      min,
      max,
      value: state.backup_date,
      hint: COPY.wizard.steps.when.backupHelp,
      onInput: (v) => {
        set("backup_date", v);
        revalidate();
      },
    });
    backup.control.addEventListener("change", () => dateRangeCheck("backup_date", backup));
    targets.set("preferred_date", { focusId: preferred.control.id, setError: preferred.setError });
    targets.set("backup_date", { focusId: backup.control.id, setError: backup.setError });

    const timeStatus = liveRegion();
    const timeHost = h("div", { class: "stack" });
    const renderTime = (announceIt: boolean): void => {
      clear(timeHost);
      if (state.time_of_day !== "specific") return;
      const f = createField({
        name: "specific_time",
        label: UI.startTime,
        need: "required",
        type: "time",
        step: "900",
        value: state.specific_time,
        onInput: (v) => {
          set("specific_time", v);
          revalidate();
        },
      });
      targets.set("specific_time", { focusId: f.control.id, setError: f.setError });
      timeHost.appendChild(f.root);
      if (announceIt) announce(timeStatus, UI.startTimeShown);
    };
    const options = (Object.keys(COPY.wizard.steps.when.timeOptions) as Array<keyof typeof COPY.wizard.steps.when.timeOptions>).map((k) => ({ value: k, label: COPY.wizard.steps.when.timeOptions[k] }));
    const time = createRadioGroup({
      name: "time_of_day",
      legend: COPY.wizard.steps.when.timeLabel,
      options,
      value: state.time_of_day,
      itemClass: "segmented",
      className: "choice-group",
      onChange: (v) => {
        set("time_of_day", v);
        renderTime(true);
        revalidate();
      },
    });
    targets.set("time_of_day", { focusId: time.inputs[0]?.id || "time-first", setError: time.setError });
    renderTime(false);
    const help = h("p", { class: "text-secondary text-footnote" }, UI.goldenHint);
    return {
      node: h("div", { class: "stack" }, preferred.root, backup.root, time.root, timeHost, timeStatus, help),
      targets,
    };
  };

  /* ---------------- step 3: where ---------------- */

  const stepWhere = (): StepView => {
    const targets = new Map<string, Target>();
    card?.destroy();
    card = createGoldenHourCard({
      beachHint: () => state.time_of_day === "evening",
      onScore: (score) => set("forecast_score_shown", score === null ? "none" : String(score)),
    });
    const options = LOCATION_IDS.map((id) => ({ value: id, label: LOCATION_COPY[id].name, hint: LOCATION_COPY[id].hint }));
    const group = createRadioGroup({
      name: "location",
      legend: UI.locationLegend,
      options,
      value: state.location,
      need: "required",
      onChange: (v) => {
        set("location", v);
        card?.update(v as LocationId, state.preferred_date || null);
        revalidate();
      },
    });
    targets.set("location", { focusId: group.inputs[0]?.id || "location-first", setError: group.setError });
    if (state.location) card.update(state.location as LocationId, state.preferred_date || null);
    return { node: h("div", { class: "stack" }, h("p", { class: "text-secondary" }, COPY.wizard.steps.when.locationHelp), group.root, card.root), targets };
  };

  /* ---------------- step 4: who ---------------- */

  const stepWho = (): StepView => {
    const targets = new Map<string, Target>();
    const reg = (name: string, focusId: string, setError: (m: string | null) => void): void => void targets.set(name, { focusId, setError });
    const adults = createStepper({
      name: "adults",
      label: COPY.wizard.steps.details.adultsLabel,
      value: Number(state.adults) || 1,
      min: 1,
      max: 20,
      fewerLabel: UI.fewer("adults"),
      moreLabel: UI.more("adults"),
      onChange: (n) => {
        set("adults", String(n));
        revalidate();
      },
    });
    const children = createStepper({
      name: "children",
      label: COPY.wizard.steps.details.childrenLabel,
      value: Number(state.children) || 0,
      min: 0,
      max: 20,
      fewerLabel: UI.fewer("children"),
      moreLabel: UI.more("children"),
      onChange: (n) => {
        set("children", String(n));
        revalidate();
      },
    });
    reg("adults", adults.input.id, adults.setError);
    reg("children", children.input.id, children.setError);
    const pets = createCheckbox({ name: "pets", label: UI.petsLabel, checked: state.pets === "yes", onChange: (c) => set("pets", c ? "yes" : "no") });
    const name = createField({ name: "name", label: UI.nameLabel, need: "required", autocomplete: "name", value: state.name, onInput: (v) => (set("name", v), revalidate()) });
    const pron = createField({ name: "name_pronunciation", label: COPY.wizard.steps.details.pronunciationLabel, need: "optional", value: state.name_pronunciation, onInput: (v) => set("name_pronunciation", v) });
    const email = createField({
      name: "email",
      label: COPY.wizard.steps.details.emailLabel,
      need: "required",
      type: "email",
      autocomplete: "email",
      inputmode: "email",
      hint: COPY.wizard.steps.details.emailHelp,
      value: state.email,
      onInput: (v) => (set("email", v), revalidate()),
      onBlur: (v) => {
        if (v.trim() === "") return;
        const key = validateSteps(state, [4])["email"];
        email.setError(key ? errorText(key, now()) : null);
      },
    });
    const phone = createField({ name: "phone", label: COPY.wizard.steps.details.phoneLabel, need: "optional", type: "tel", autocomplete: "tel", inputmode: "tel", value: state.phone, onInput: (v) => (set("phone", v), revalidate()) });
    const method = createRadioGroup({
      name: "contact_method",
      legend: UI.contactMethodLegend,
      options: (["email", "phone", "text"] as const).map((k) => ({ value: k, label: COPY.wizard.steps.details.contactMethods[k] })),
      value: state.contact_method,
      itemClass: "segmented",
      className: "choice-group",
      onChange: (v) => (set("contact_method", v), revalidate()),
    });
    const purpose = createField({ name: "purpose", label: COPY.wizard.steps.details.purposeLabel, need: "optional", value: state.purpose, onInput: (v) => set("purpose", v) });
    const notes = createField({ name: "notes", label: COPY.wizard.steps.details.notesLabel, need: "optional", rows: 4, value: state.notes, hint: isQuoteRequest(state) ? QUOTE_REQUEST.notesPrompt : COPY.wizard.steps.details.notesHelp, onInput: (v) => (set("notes", v), updateCounter(v), revalidate()) });
    const counterId = "notes-counter";
    const counter = h("p", { class: "text-footnote text-secondary", id: counterId }, UI.notesCount(state.notes.length, 2000));
    const counterLive = liveRegion();
    notes.describeWith(counterId);
    let nearAnnounced = false;
    function updateCounter(v: string): void {
      counter.textContent = UI.notesCount(v.length, 2000);
      const left = 2000 - v.length;
      if (left <= 100 && !nearAnnounced) {
        nearAnnounced = true;
        announce(counterLive, left < 0 ? UI.notesTooLong : UI.notesLimitNear(left));
      } else if (left > 100) nearAnnounced = false;
    }
    const consent = createCheckbox({ name: "consent", label: UI.consentLabel, need: "required", checked: state.consent === "yes", onChange: (c) => (set("consent", c ? "yes" : ""), revalidate()) });
    reg("name", name.control.id, name.setError);
    reg("name_pronunciation", pron.control.id, pron.setError);
    reg("email", email.control.id, email.setError);
    reg("phone", phone.control.id, phone.setError);
    reg("contact_method", method.inputs[0]?.id || "contact-first", method.setError);
    reg("purpose", purpose.control.id, purpose.setError);
    reg("notes", notes.control.id, notes.setError);
    reg("consent", consent.input.id, consent.setError);
    const privacyLink = h("a", { href: "/privacy", "data-link": "", class: "link-block" }, UI.consentLink);
    // School Plays has children in the show: Dawn's reminder to keep their names out of the request.
    const quoteNote = isQuoteRequest(state) ? h("p", { class: "text-secondary" }, QUOTE_REQUEST.privacyNote) : null;
    return {
      node: h("div", { class: "stack" }, h("p", { class: "text-secondary" }, COPY.wizard.steps.details.help), quoteNote, adults.root, children.root, pets.root, name.root, pron.root, email.root, phone.root, method.root, purpose.root, notes.root, counter, counterLive, consent.root, privacyLink),
      targets,
    };
  };

  /* ---------------- step 5: review and pay (or review and send, for a quote request) ---------------- */

  const stepReview = (): StepView => {
    const targets = new Map<string, Target>();
    const pkg = packageOf(state);
    const quoteOnly = pkg !== null && isQuoteRequest(state);
    const q = quoteFor(state);
    const change = (step: number, what: string): HTMLElement => {
      const link = h("a", { class: "summary__change", href: "/book" }, "Change", h("span", { class: "visually-hidden" }, ` ${what}`));
      link.addEventListener("click", (e) => {
        e.preventDefault();
        goToStep(step, { returnToReview: true });
      });
      return link;
    };
    const row = (label: string, value: string, step: number, what: string): HTMLElement =>
      h("div", { class: "summary__row" }, h("dt", {}, label), h("dd", {}, h("span", { class: "summary__value" }, value), change(step, what)));
    const S = COPY.wizard.steps.review.summary;
    const sessionValue = pkg ? `${PACKAGES[pkg].name} · ${PACKAGES[pkg].length}` : "";
    const timeValue = (COPY.wizard.steps.when.timeOptions as Record<string, string>)[state.time_of_day] ?? "";
    const specific = state.time_of_day === "specific" && state.specific_time ? ` · ${clockFromTimeInput(state.specific_time)}` : "";
    const locationValue = (LOCATION_COPY as Record<string, { name: string }>)[state.location]?.name ?? "";
    const people = COPY.wizard.steps.review.peopleLine(Number(state.adults) || 0, Number(state.children) || 0, state.pets === "yes");
    const summary = h(
      "dl",
      { class: "summary" },
      row(S.session, sessionValue, 1, UI.review.changeWhat.session),
      row(S.date, state.preferred_date ? dateLabelLong(state.preferred_date) : "", 2, UI.review.changeWhat.date),
      row(S.backup, state.backup_date ? dateLabelLong(state.backup_date) : S.noBackup, 2, UI.review.changeWhat.backup),
      row(S.time, `${timeValue}${specific}`, 2, UI.review.changeWhat.time),
      row(S.location, locationValue, 3, UI.review.changeWhat.location),
      row(S.people, people, 4, UI.review.changeWhat.people),
      row(S.contact, `${state.name.trim()}, ${state.email.trim()}`, 4, UI.review.changeWhat.contact),
    );

    // Priced session: price summary, deposit terms and the Pay button. Quote request: "What happens next" only.
    const money = (label: string, cents: number | null, cls: string): HTMLElement =>
      h("div", { class: `price-line ${cls}` }, h("dt", {}, label), h("dd", { class: "amount" }, cents === null ? "" : formatUsd(cents)));
    let middle: Array<HTMLElement | null>;
    const describedBy: string[] = [];
    let terms: ReturnType<typeof createCheckbox> | null = null;
    if (quoteOnly) {
      middle = [
        h("section", { class: "card", "aria-labelledby": "next-heading" }, h("h2", { id: "next-heading" }, UI.quote.nextHeading), h("p", {}, QUOTE_REQUEST.reviewNote)),
      ];
    } else {
      const priceSection = h(
        "section",
        { class: "card", "aria-labelledby": "price-heading" },
        h("h2", { id: "price-heading" }, UI.review.priceHeading),
        h(
          "dl",
          { class: "price-list" },
          money(S.total, q?.totalCents ?? null, "price-line--total-first"),
          money(S.deposit, q?.depositCents ?? null, "price-line--deposit"),
          money(S.balance, q?.balanceCents ?? null, ""),
          money(UI.review.payNow, q?.depositCents ?? null, "price-line--total"),
        ),
      );
      const policy = h("p", { class: "policy-note", id: "policy-note" }, POLICY.short);
      describedBy.push("policy-note");
      // "Either" sessions (indoor or outdoor): the free weather move depends on the questionnaire answer.
      const weatherNote = pkg && PACKAGES[pkg].setting === "either" ? h("p", { class: "text-secondary text-footnote", id: "weather-note" }, WEATHER_MOVE.eitherSetting) : null;
      if (weatherNote) describedBy.push("weather-note");
      terms = createCheckbox({ name: "terms_accepted", label: POLICY.checkboxLabel, need: "required", checked: state.terms_accepted === "yes", onChange: (c) => (set("terms_accepted", c ? "yes" : ""), revalidate()) });
      targets.set("terms_accepted", { focusId: terms.input.id, setError: terms.setError });
      middle = [priceSection, policy, weatherNote, terms.root];
    }

    const alertRegion = h("div", { role: "alert", class: "wizard__alert", tabindex: "-1" });
    const payStatus = h("div", { role: "status", "aria-live": "polite", class: "pay-bar__status" });
    const deposit = q ? formatUsd(q.depositCents) : "";
    const idleLabel = quoteOnly ? QUOTE_REQUEST.submit : COPY.wizard.steps.review.payButton(deposit);
    const payBtn = h("button", { type: "submit", class: "btn btn--primary btn--block", id: quoteOnly ? "send-quote" : "pay-button" }, idleLabel);
    if (describedBy.length > 0) payBtn.setAttribute("aria-describedby", describedBy.join(" "));
    const saveBtn = h("button", { type: "button", class: "btn btn--secondary btn--block", id: "save-draft", hidden: true }, COPY.wizard.offline.saveForLater);
    const payBar = h(
      "div",
      { class: "pay-bar", role: "group", "aria-label": quoteOnly ? UI.quote.sendGroup : UI.review.payGroup },
      payStatus,
      payBtn,
      saveBtn,
      quoteOnly ? null : h("p", { class: "pay-bar__note" }, UI.review.checkoutNote),
    );
    const back = h("button", { type: "button", class: "btn btn--secondary" }, UI.back);
    back.addEventListener("click", () => goToStep(4));

    const fit = (): void => {
      // BP4: a bar taller than 35% of the viewport stops being sticky.
      payBar.classList.remove("pay-bar--static");
      if (payBar.offsetHeight > window.innerHeight * 0.35) payBar.classList.add("pay-bar--static");
      main.classList.toggle("page--pay", !payBar.classList.contains("pay-bar--static"));
      document.documentElement.style.setProperty("--pay-bar-height", payBar.classList.contains("pay-bar--static") ? "0px" : `${Math.ceil(payBar.getBoundingClientRect().height)}px`);
    };

    const showOnline = (online: boolean, announceChange: boolean): void => {
      payBtn.toggleAttribute("disabled", !online || sending);
      saveBtn.hidden = online && failures === 0;
      payStatus.textContent = online ? (announceChange ? UI.review.backOnline : "") : quoteOnly ? UI.quote.needsConnection : UI.review.needsConnection;
      fit();
    };

    const sendFailedMessage = (): void => {
      clear(alertRegion);
      // A quote request charges nothing, so its message never mentions a charge.
      const parts: Array<Node | string> = [quoteOnly ? QUOTE_REQUEST.failed : UI.review.sendFailed];
      if (failures >= 3) parts.push(" ", h("a", { href: `mailto:${CONTACT_EMAIL}` }, UI.review.emailDaniella));
      append(alertRegion, h("p", {}, ...parts));
      alertRegion.focus();
    };

    const setSending = (on: boolean): void => {
      sending = on;
      payBtn.toggleAttribute("disabled", on || !isOnline());
      payBtn.setAttribute("aria-busy", String(on));
      payBtn.textContent = on ? (quoteOnly ? QUOTE_REQUEST.sending : UI.review.sending) : idleLabel;
      // Clear "Sending your request…" when sending stops, so it never lingers beside a failure message.
      if (on) payStatus.textContent = UI.review.sendingStatus;
      else if (payStatus.textContent === UI.review.sendingStatus) payStatus.textContent = "";
    };

    const validateAll = (): boolean => {
      const errors = validateSteps(state, [1, 2, 3, 4, 5], { now: now() });
      showingErrors = true;
      applyErrors(errors, true);
      return Object.keys(errors).length === 0;
    };

    const pay = async (): Promise<void> => {
      if (sending || !isOnline() || !pkg) return;
      clear(alertRegion);
      if (!validateAll()) return;
      const ref = ensureBookingRef(state, now());
      save();
      const parsed = makeBookingSchema(now).safeParse(wireValues(state));
      if (!parsed.success) {
        applyErrors({ _form: "form.invalid" }, true);
        return;
      }
      setSending(true);
      let ok = false;
      try {
        const res = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: toFormBody("booking", parsed.data) });
        ok = res.ok;
      } catch {
        ok = false;
      }
      if (destroyed) return;
      if (!ok) {
        failures += 1;
        setSending(false);
        if (!isOnline()) {
          showOnline(false, false);
          saveBtn.hidden = false;
          return;
        }
        saveBtn.hidden = false;
        sendFailedMessage();
        return;
      }
      // A quote request stops here: nothing to pay, so no Payment Link, no redirect and no stored booking ref.
      if (!isPricedPackageId(pkg)) {
        showQuoteReceived(ref);
        return;
      }
      // Only now (a 2xx) may the client go to Stripe.
      try {
        rememberSubmittedBookingRef(ref, undefined, { packageId: pkg });
        rememberBackupGiven(state.backup_date !== "");
        location.assign(paymentLinkUrl(pkg, { bookingRef: ref, email: state.email.trim() }));
      } catch {
        setSending(false);
        clear(alertRegion);
        append(alertRegion, h("p", {}, COPY.wizard.steps.review.errors.linkMissing));
        alertRegion.focus();
      }
    };

    const saveForLater = async (): Promise<void> => {
      clear(alertRegion);
      if (!validateAll()) return;
      ensureBookingRef(state, now());
      save();
      const parsed = makeBookingSchema(now).safeParse(wireValues(state));
      if (!parsed.success) return;
      try {
        const fields = Object.fromEntries(new URLSearchParams(toFormBody("booking", parsed.data)));
        await saveDraft(fields);
        payStatus.textContent = UI.review.savedNotSent;
        // Not awaited: when sync can't register, the prompt appears on the next open (promptToSendSavedDrafts).
        void registerBackgroundSync().catch(() => undefined);
      } catch {
        append(alertRegion, h("p", {}, UI.review.saveFailed));
      }
    };
    saveBtn.addEventListener("click", () => void saveForLater());
    payBtn.addEventListener("click", (e) => {
      e.preventDefault();
      void pay();
    });
    hooks.fit = fit;
    // F-6: publish the real bar height (CSSOM only, allowed by the CSP) so padding and scroll-padding match it.
    if (typeof ResizeObserver !== "undefined") {
      payBarObserver = new ResizeObserver(() => {
        // A static bar (BP4) is in the flow and reserves no space. Set on <html> so scroll-padding sees it too.
        const reserve = payBar.classList.contains("pay-bar--static") ? 0 : Math.ceil(payBar.getBoundingClientRect().height);
        document.documentElement.style.setProperty("--pay-bar-height", `${reserve}px`);
      });
      payBarObserver.observe(payBar);
    }
    hooks.online = (online, announceChange) => showOnline(online, announceChange);

    if (q && lastReviewTotal !== null && lastReviewTotal !== q.totalCents) {
      queueMicrotask(() => announce(status, UI.review.priceChanged(formatUsd(q.totalCents), formatUsd(q.depositCents))));
    }
    lastReviewTotal = q ? q.totalCents : null;

    return {
      node: h("div", { class: "stack" }, summary, ...middle, alertRegion, h("div", { class: "step-actions" }, back), payBar),
      targets,
    };
  };

  /** A quote request was saved (2xx): replace the form in place. No navigation, no Stripe, no install prompt. */
  const showQuoteReceived = (ref: string): void => {
    finished = true;
    stopPayBarObserver();
    hooks.fit = null;
    hooks.online = null;
    card?.destroy();
    card = null;
    ctx.shell.setTabBarHidden(false);
    main.classList.remove("page--pay");
    document.title = pageTitle(QUOTE_REQUEST.receivedTitle);
    const title = h("h1", { tabindex: "-1", id: "page-title" }, QUOTE_REQUEST.receivedTitle);
    const done = liveRegion();
    clear(main);
    append(
      main,
      h(
        "div",
        { class: "stack" },
        title,
        h("p", {}, QUOTE_REQUEST.receivedBody),
        h("p", { class: "reference" }, QUOTE_REQUEST.receivedRef.replace("{ref}", ref)),
        h("p", {}, UI.quote.reply),
        h("a", { class: "btn btn--secondary", href: "/", "data-link": "" }, UI.quote.homeLink),
      ),
      done,
    );
    announce(done, QUOTE_REQUEST.receivedTitle);
    title.focus();
    // The answers are no longer needed on this device (no PII is kept after sending). A fresh ref for any
    // later booking, so one Stripe client_reference_id never matches two form entries (security note N-1).
    clearState();
    clearPendingBookingRef();
  };

  const onResize = (): void => hooks.fit?.();
  window.addEventListener("resize", onResize);

  /* ---------------- navigation ---------------- */

  const continueFrom = (): void => {
    showingErrors = true;
    const errors = validateSteps(state, [state.step], { now: now() });
    applyErrors(errors, true);
    if (Object.keys(errors).length > 0) return;
    showingErrors = false;
    if (returnToReview && state.step < 5) {
      returnToReview = false;
      goToStep(5);
    } else goToStep(state.step + 1);
  };

  function goToStep(step: number, opts: { returnToReview?: boolean; replace?: boolean } = {}): void {
    if (step < 1 || step > TOTAL_STEPS) return;
    if (opts.returnToReview !== undefined) returnToReview = opts.returnToReview;
    state.step = step;
    save();
    if (opts.replace) history.replaceState({ step }, "", "/book");
    else history.pushState({ step }, "", "/book");
    showStep(true);
  }

  function refreshReview(): void {
    hooks.online?.(isOnline(), false);
    hooks.fit?.();
  }

  function stopPayBarObserver(): void {
    payBarObserver?.disconnect();
    payBarObserver = null;
    document.documentElement.style.removeProperty("--pay-bar-height");
  }

  function showStep(moveFocus: boolean): void {
    if (destroyed || finished) return;
    showingErrors = false;
    hooks.fit = null;
    hooks.online = null;
    stopPayBarObserver();
    if (state.step !== 3) {
      card?.destroy();
      card = null;
    }
    const n = state.step;
    const builders = [stepSession, stepWhen, stepWhere, stepWho, stepReview] as const;
    const built = builders[n - 1]?.() ?? stepSession();
    view = built;
    ctx.shell.setTabBarHidden(n === 5);
    main.classList.toggle("page--pay", n === 5);
    const title = n === 5 && isQuoteRequest(state) ? UI.steps.reviewQuote : (STEP_TITLES[n - 1] ?? "");
    document.title = pageTitle(`${COPY.wizard.stepOf(n, TOTAL_STEPS)}: ${UI.steps.shortTitles[n - 1] ?? ""}`);
    const h1 = h("h1", { tabindex: "-1", id: "step-title" }, `${COPY.wizard.stepOf(n, TOTAL_STEPS)} · ${title}`);
    const progress = h("div", { class: `progress progress--${n}`, "aria-hidden": "true" }, h("span", { class: "progress__bar" }));
    summaryHost = h("div", { class: "summary-host" });
    const actions = h("div", { class: "step-actions" });
    if (n > 1 && n < 5) {
      const back = h("button", { type: "button", class: "btn btn--secondary" }, UI.back);
      back.addEventListener("click", () => goToStep(n - 1));
      actions.appendChild(back);
    }
    if (n < 5) actions.appendChild(h("button", { type: "submit", class: "btn btn--primary" }, UI.continue));
    const section = h("section", { class: "stack", "aria-labelledby": "step-title" }, progress, h1, summaryHost, built.node, n < 5 ? actions : null);
    clear(stepHost);
    stepHost.appendChild(section);
    renderOffline();
    refreshReview();
    if (moveFocus) h1.focus();
  }

  const renderOffline = (): void => {
    clear(offlineRegion);
    if (state.step < 5 && !isOnline()) append(offlineRegion, h("p", { class: "banner banner--offline" }, UI.offlineBanner));
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.step < 5) continueFrom();
    else if (isOnline()) void form.querySelector("#pay-button, #send-quote")?.dispatchEvent(new MouseEvent("click", { cancelable: true, bubbles: true }));
  });

  stopConnectivity = onConnectivityChange((online) => {
    renderOffline();
    hooks.online?.(online, true);
  });

  showStep(false);

  return {
    cleanup() {
      destroyed = true;
      card?.destroy();
      stopConnectivity?.();
      stopPayBarObserver();
      window.removeEventListener("resize", onResize);
      ctx.shell.setTabBarHidden(false);
      main.classList.remove("page--pay");
    },
    onPopState(popped) {
      // After a quote request was sent the wizard is gone: let the router draw a fresh /book.
      if (finished) return false;
      const s = (popped as { step?: unknown } | null)?.step;
      const target = typeof s === "number" && s >= 1 && s <= TOTAL_STEPS ? s : 1;
      state.step = target;
      save();
      showStep(true);
      return true;
    },
  };
}

/** sessionStorage flag (no PII) so deposit-received knows whether to suggest a backup date. */
export const BACKUP_GIVEN_KEY = "pb-backup-given";

function rememberBackupGiven(given: boolean): void {
  try {
    if (given) window.sessionStorage.setItem(BACKUP_GIVEN_KEY, "1");
    else window.sessionStorage.removeItem(BACKUP_GIVEN_KEY);
  } catch {
    // Storage may be blocked. The tip is then shown.
  }
}

/** Called by the deposit-received page: forget the wizard answers (no PII is kept after payment).
 */
export function forgetWizard(): void {
  clearState();
}
