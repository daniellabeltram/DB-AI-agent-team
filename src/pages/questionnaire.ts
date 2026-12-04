// Stage 2 questionnaire. Posts to the "questionnaire" Netlify form. The link Daniella sends carries
// ?ref&package&date&location, which prefill the fields (SC 3.3.7). No personal data in the link.
import { COPY, LOCATION_COPY } from "../content/copy";
import { PACKAGES, PACKAGE_IDS, QUESTIONNAIRE_BRANCHES, WEATHER_MOVE, type BranchField } from "../content/policy";
import { CONTACT_EMAIL, pageTitle, UI } from "../components/ui-text";
import { clear, append, h, liveRegion, announce } from "../components/dom";
import { createErrorSummary, type SummaryItem } from "../components/error-summary";
import { createCheckbox, createField, createRadioGroup, type Field } from "../components/field";
import { QUESTIONNAIRE_QUERY, type QuestionnaireField } from "../lib/contracts";
import { issuesByField, questionnaireSchema, questionnaireSubject, toFormBody } from "../lib/booking-schema";
import { isBookingRef } from "../lib/booking-ref";
import { isValidYmd } from "../lib/golden-hour";
import { LOCATION_IDS, isLocationId } from "../lib/locations";
import { isPackageId } from "../lib/pricing";
import type { PageContext } from "./context";

const LABELS: Readonly<Record<string, string>> = {
  booking_ref: UI.questionnaire.bookingRef,
  package: "Session",
  preferred_date: "Session date",
  location: "Location",
  consent: "Consent",
};

function messageFor(key: string): string {
  switch (key) {
    case "booking_ref.required":
    case "booking_ref.invalid":
      return UI.questionnaire.refInvalid;
    case "consent.required":
    case "consent.invalid":
      return UI.consentRequired;
    case "package.required":
    case "package.invalid":
      return UI.chooseSessionError;
    case "location.required":
    case "location.invalid":
      return UI.locationRequired;
    case "preferred_date.required":
    case "preferred_date.invalid":
      return UI.dateRequired;
    default:
      return key.endsWith("too_long") ? "Please shorten this answer." : COPY.wizard.steps.review.errors.fixFields;
  }
}

export function renderQuestionnaire(ctx: PageContext): void {
  document.title = pageTitle(UI.questionnaire.h1);
  const q = ctx.query;
  const prefill: Partial<Record<QuestionnaireField, string>> = {};
  for (const [param, field] of Object.entries(QUESTIONNAIRE_QUERY)) {
    const v = q.get(param);
    if (v) prefill[field] = v;
  }
  const values: Record<string, string> = {
    booking_ref: isBookingRef(prefill.booking_ref) ? prefill.booking_ref : "",
    package: isPackageId(prefill.package) ? prefill.package : "",
    preferred_date: prefill.preferred_date && isValidYmd(prefill.preferred_date) ? prefill.preferred_date : "",
    location: isLocationId(prefill.location) ? prefill.location : "",
    people: "",
    must_have_shots: "",
    avoid: "",
    wardrobe: "",
    comfort_needs: "",
    indoor_outdoor: "",
    event_timeline: "",
    deadline: "",
    notes: "",
    consent: "",
  };
  const prefilled = ["booking_ref", "package", "preferred_date", "location"].some((k) => values[k]);

  const fields = new Map<string, { id: string; setError(m: string | null): void }>();
  const text = (name: string, label: string, opts: Partial<Parameters<typeof createField>[0]> = {}): Field => {
    const f = createField({ name, label, need: opts.need ?? "optional", value: values[name] ?? "", onInput: (v) => (values[name] = v), ...opts });
    fields.set(name, { id: f.control.id, setError: f.setError });
    return f;
  };
  const ref = text("booking_ref", UI.questionnaire.bookingRef, { need: "required", hint: UI.questionnaire.refHelp, autocomplete: "off" });
  // Every id is listed, rush included: Daniella's email link may carry either headshots id.
  const pkg = text("package", "Session", {
    need: "required",
    options: [{ value: "", label: "Choose a session" }, ...PACKAGE_IDS.map((id) => ({ value: id, label: PACKAGES[id].name }))],
    onInput: (v) => {
      values["package"] = v;
      applyBranch();
    },
  });
  const date = text("preferred_date", "Session date", { need: "required", type: "date" });
  const place = text("location", "Location", { need: "required", options: [{ value: "", label: UI.planner.selectPlaceholder }, ...LOCATION_IDS.map((id) => ({ value: id, label: LOCATION_COPY[id].name }))] });
  const people = text("people", UI.questionnaire.people, { rows: 3 });
  const must = text("must_have_shots", UI.questionnaire.mustHave, { rows: 3 });
  const avoid = text("avoid", UI.questionnaire.avoid, { rows: 2 });
  const wardrobe = text("wardrobe", UI.questionnaire.wardrobe, { rows: 2 });
  const comfort = text("comfort_needs", UI.questionnaire.comfort, { rows: 2 });
  const timeline = text("event_timeline", UI.questionnaire.eventTimeline, { rows: 3 });
  const deadline = text("deadline", UI.questionnaire.deadline, { type: "date" });
  const notes = text("notes", UI.questionnaire.notes, { rows: 3 });
  const where = createRadioGroup({
    name: "indoor_outdoor",
    legend: `${UI.questionnaire.indoorOutdoor} (optional)`,
    options: (["outdoor", "indoor", "both"] as const).map((v) => ({ value: v, label: UI.questionnaire.options[v] })),
    value: values["indoor_outdoor"] ?? "",
    itemClass: "segmented",
    className: "choice-group",
    onChange: (v) => (values["indoor_outdoor"] = v),
  });
  const whereHint = h("p", { class: "field__hint", id: "indoor-outdoor-hint" });

  // Branches: each session sees only the questions that change its plan (data minimization).
  const branchRoots: Readonly<Record<BranchField, { root: HTMLElement; defaultLabel: string }>> = {
    people: { root: people.root, defaultLabel: UI.questionnaire.people },
    must_have_shots: { root: must.root, defaultLabel: UI.questionnaire.mustHave },
    avoid: { root: avoid.root, defaultLabel: UI.questionnaire.avoid },
    wardrobe: { root: wardrobe.root, defaultLabel: UI.questionnaire.wardrobe },
    comfort_needs: { root: comfort.root, defaultLabel: UI.questionnaire.comfort },
    indoor_outdoor: { root: where.root, defaultLabel: UI.questionnaire.indoorOutdoor },
    event_timeline: { root: timeline.root, defaultLabel: UI.questionnaire.eventTimeline },
    deadline: { root: deadline.root, defaultLabel: UI.questionnaire.deadline },
  };
  const branchNames = Object.keys(branchRoots) as BranchField[];
  /** Questions hidden for the chosen session; their answers are sent empty. */
  let hiddenNames: BranchField[] = [];

  function applyBranch(): void {
    const id = isPackageId(values["package"]) ? values["package"] : null;
    const branch = id ? QUESTIONNAIRE_BRANCHES[id] : null;
    hiddenNames = [];
    for (const name of branchNames) {
      const { root, defaultLabel } = branchRoots[name];
      const hide = branch !== null && !branch.show.includes(name);
      root.hidden = hide;
      root.style.display = hide ? "none" : "";
      if (hide) hiddenNames.push(name);
      const labelEl = root.querySelector(".field__label, .choice-group__legend");
      const wanted = branch?.labels[name];
      if (labelEl?.firstChild && name !== "indoor_outdoor") labelEl.firstChild.nodeValue = wanted ?? defaultLabel;
    }
    // "Either" sessions: the answer decides whether a free weather move can apply.
    const showHint = id !== null && PACKAGES[id].setting === "either" && !hiddenNames.includes("indoor_outdoor");
    whereHint.textContent = showHint ? WEATHER_MOVE.eitherSetting : "";
    whereHint.hidden = !showHint;
  }

  const consent = createCheckbox({ name: "consent", label: UI.questionnaire.consent, need: "required", checked: false, onChange: (c) => (values["consent"] = c ? "yes" : "") });
  fields.set("consent", { id: consent.input.id, setError: consent.setError });

  const summaryHost = h("div", {});
  const alertRegion = h("div", { role: "alert", tabindex: "-1" });
  const status = liveRegion();
  const submit = h("button", { type: "submit", class: "btn btn--primary btn--block" }, COPY.questionnaire.submit);
  const form = h(
    "form",
    { class: "stack", novalidate: "" },
    prefilled ? h("p", { class: "banner banner--info" }, UI.questionnaire.prefilledNote) : null,
    summaryHost,
    ref.root,
    pkg.root,
    date.root,
    place.root,
    people.root,
    must.root,
    avoid.root,
    wardrobe.root,
    comfort.root,
    where.root,
    whereHint,
    timeline.root,
    deadline.root,
    notes.root,
    consent.root,
    alertRegion,
    submit,
  );
  applyBranch();
  const h1 = h("h1", { tabindex: "-1", id: "page-title" }, UI.questionnaire.h1);
  append(ctx.shell.main, h("div", { class: "stack" }, h1, h("p", { class: "text-secondary" }, COPY.questionnaire.intro), form, status));

  let sending = false;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (sending) return;
    clear(alertRegion);
    const wire: Record<string, string> = { "bot-field": "", subject: values["booking_ref"] ? questionnaireSubject(values["booking_ref"]) : "", ...values };
    for (const name of hiddenNames) wire[name] = "";
    const parsed = questionnaireSchema.safeParse(wire);
    clear(summaryHost);
    for (const f of fields.values()) f.setError(null);
    if (!parsed.success) {
      const errors = issuesByField(parsed.error);
      const items: SummaryItem[] = [];
      for (const [name, key] of Object.entries(errors)) {
        const target = fields.get(name);
        const message = messageFor(key);
        target?.setError(message);
        items.push({ targetId: target?.id ?? null, label: LABELS[name] ?? name, message });
      }
      const summary = createErrorSummary(items);
      summaryHost.appendChild(summary);
      summary.focus();
      return;
    }
    sending = true;
    submit.setAttribute("disabled", "");
    submit.textContent = UI.questionnaire.sending;
    void (async () => {
      let ok = false;
      try {
        const res = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: toFormBody("questionnaire", parsed.data) });
        ok = res.ok;
      } catch {
        ok = false;
      }
      if (ok) {
        clear(form);
        append(form, h("p", { class: "banner banner--info" }, COPY.questionnaire.sent));
        announce(status, COPY.questionnaire.sent);
        return;
      }
      sending = false;
      submit.removeAttribute("disabled");
      submit.textContent = COPY.questionnaire.submit;
      append(alertRegion, h("p", {}, UI.questionnaire.sendFailed, " ", h("a", { href: `mailto:${CONTACT_EMAIL}` }, UI.review.emailDaniella)));
      alertRegion.focus();
    })();
  });
}
