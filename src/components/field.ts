// Labelled form fields with inline errors (G8, G9). Every control has a visible <label>;
// errors are tied with aria-describedby and aria-invalid.
import { append, h, uid } from "./dom";
import { UI } from "./ui-text";

export type Need = "required" | "optional" | "none";

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export interface FieldOptions {
  name: string;
  label: string;
  need?: Need;
  hint?: string;
  value?: string;
  type?: string;
  autocomplete?: string;
  inputmode?: string;
  min?: string;
  max?: string;
  step?: string;
  rows?: number;
  options?: ReadonlyArray<{ value: string; label: string }>;
  onInput?: (value: string) => void;
  onBlur?: (value: string) => void;
}

export interface Field {
  root: HTMLElement;
  control: Control;
  setError(message: string | null): void;
  /** Extra text ids (for example a counter) added to aria-describedby. */
  describeWith(id: string): void;
}

/** Remove a trailing "(optional)" or "(required)" so the label isn't doubled. */
export function plainLabel(text: string): string {
  return text.replace(/\s*\((optional|required)\)\s*$/i, "").trim();
}

export function needSuffix(need: Need): HTMLElement | null {
  if (need === "none") return null;
  return h("span", { class: "field__optional" }, ` ${need === "required" ? UI.required : UI.optional}`);
}

export function createField(opts: FieldOptions): Field {
  const id = uid(`f-${opts.name}`);
  const need = opts.need ?? "none";
  const label = h("label", { class: "field__label", for: id }, plainLabel(opts.label), needSuffix(need));
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const hint = opts.hint ? h("p", { class: "field__hint", id: hintId }, opts.hint) : null;

  let control: Control;
  if (opts.options) {
    const select = h("select", { class: "select", id, name: opts.name });
    for (const o of opts.options) {
      const option = h("option", { value: o.value }, o.label);
      select.appendChild(option);
    }
    select.value = opts.value ?? "";
    control = select;
  } else if (opts.rows) {
    const area = h("textarea", { class: "input", id, name: opts.name, rows: opts.rows });
    area.value = opts.value ?? "";
    control = area;
  } else {
    control = h("input", {
      class: "input",
      id,
      name: opts.name,
      type: opts.type ?? "text",
      autocomplete: opts.autocomplete,
      inputmode: opts.inputmode,
      min: opts.min,
      max: opts.max,
      step: opts.step,
    });
    (control as HTMLInputElement).value = opts.value ?? "";
  }
  if (need === "required") control.setAttribute("aria-required", "true");
  if (opts.onInput) control.addEventListener("input", () => opts.onInput?.(control.value));
  if (opts.onBlur) control.addEventListener("blur", () => opts.onBlur?.(control.value));

  const extraIds: string[] = [];
  let errorEl: HTMLElement | null = null;
  const root = h("div", { class: "field" }, label, hint, control);

  const refresh = (): void => {
    const ids = [hint ? hintId : "", ...extraIds, errorEl ? errorId : ""].filter(Boolean);
    if (ids.length > 0) control.setAttribute("aria-describedby", ids.join(" "));
    else control.removeAttribute("aria-describedby");
  };
  refresh();

  return {
    root,
    control,
    setError(message) {
      errorEl?.remove();
      errorEl = null;
      if (message) {
        errorEl = h("p", { class: "inline-error", id: errorId }, message);
        append(root, errorEl);
        control.setAttribute("aria-invalid", "true");
      } else {
        control.removeAttribute("aria-invalid");
      }
      refresh();
    },
    describeWith(extra) {
      extraIds.push(extra);
      refresh();
    },
  };
}

/** A radio group in a fieldset (the legend names it). Returns the fieldset and its inputs. */
export interface RadioOption {
  value: string;
  label: string;
  hint?: string;
}

export interface RadioGroup {
  root: HTMLFieldSetElement;
  inputs: HTMLInputElement[];
  setError(message: string | null): void;
}

export function createRadioGroup(opts: {
  name: string;
  legend: string;
  options: readonly RadioOption[];
  value: string;
  need?: Need;
  className?: string;
  itemClass?: "choice" | "segmented";
  onChange: (value: string) => void;
}): RadioGroup {
  const id = uid(`g-${opts.name}`);
  const errorId = `${id}-error`;
  const root = h("fieldset", { class: opts.className ?? "choice-group", id });
  append(root, h("legend", { class: "choice-group__legend" }, plainLabel(opts.legend), needSuffix(opts.need ?? "none")));
  const inputs: HTMLInputElement[] = [];
  const segmented = opts.itemClass === "segmented";
  const wrap = segmented ? h("div", { class: "segmented" }) : root;
  for (const o of opts.options) {
    const input = h("input", {
      id: `${id}-${o.value}`,
      type: "radio",
      name: opts.name,
      value: o.value,
      class: segmented ? "segmented__input" : "choice-card__input",
      checked: o.value === opts.value,
    });
    input.checked = o.value === opts.value;
    input.addEventListener("change", () => {
      if (input.checked) opts.onChange(o.value);
    });
    inputs.push(input);
    if (segmented) {
      append(wrap, h("label", { class: "segmented__item" }, input, h("span", { class: "segmented__label" }, o.label)));
    } else {
      append(
        wrap,
        h(
          "label",
          { class: "choice-card" },
          input,
          h("span", { class: "choice-card__body" }, h("span", { class: "choice-card__title" }, o.label), o.hint ? h("span", { class: "choice-card__meta" }, o.hint) : null),
        ),
      );
    }
  }
  if (segmented) append(root, wrap);
  let errorEl: HTMLElement | null = null;
  return {
    root,
    inputs,
    setError(message) {
      errorEl?.remove();
      errorEl = null;
      if (message) {
        errorEl = h("p", { class: "inline-error", id: errorId }, message);
        append(root, errorEl);
        root.setAttribute("aria-describedby", errorId);
        for (const i of inputs) i.setAttribute("aria-invalid", "true");
      } else {
        root.removeAttribute("aria-describedby");
        for (const i of inputs) i.removeAttribute("aria-invalid");
      }
    },
  };
}

/** A single checkbox row whose label spans the whole row (44 px hit area). */
export interface CheckField {
  root: HTMLElement;
  input: HTMLInputElement;
  setError(message: string | null): void;
}

export function createCheckbox(opts: {
  name: string;
  label: Node | string;
  checked: boolean;
  need?: Need;
  onChange: (checked: boolean) => void;
}): CheckField {
  const id = uid(`c-${opts.name}`);
  const errorId = `${id}-error`;
  const input = h("input", { type: "checkbox", id, name: opts.name, class: "check__input" });
  input.checked = opts.checked;
  if (opts.need === "required") input.setAttribute("aria-required", "true");
  input.addEventListener("change", () => opts.onChange(input.checked));
  const label = h("label", { class: "check__label", for: id }, opts.label);
  const root = h("div", { class: "field check" }, input, label);
  let errorEl: HTMLElement | null = null;
  return {
    root,
    input,
    setError(message) {
      errorEl?.remove();
      errorEl = null;
      if (message) {
        errorEl = h("p", { class: "inline-error", id: errorId }, message);
        append(root, errorEl);
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", errorId);
      } else {
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
      }
    },
  };
}

/** Minus, number input and plus (Adults, Children, Event hours). Buttons are 44x44. */
export interface Stepper {
  root: HTMLElement;
  input: HTMLInputElement;
  setError(message: string | null): void;
  setValue(value: number): void;
}

export function createStepper(opts: {
  name: string;
  label: string;
  value: number;
  min: number;
  max: number;
  fewerLabel: string;
  moreLabel: string;
  onChange: (value: number) => void;
  hint?: string;
}): Stepper {
  const id = uid(`s-${opts.name}`);
  const errorId = `${id}-error`;
  const label = h("label", { class: "stepper__label", for: id }, opts.label);
  const input = h("input", {
    class: "input stepper__input",
    id,
    name: opts.name,
    type: "number",
    inputmode: "numeric",
    min: opts.min,
    max: opts.max,
    step: 1,
  });
  input.value = String(opts.value);
  const minus = h("button", { type: "button", class: "stepper__btn", "aria-label": opts.fewerLabel }, "−");
  const plus = h("button", { type: "button", class: "stepper__btn", "aria-label": opts.moreLabel }, "+");
  const read = (): number => {
    const n = Number(input.value);
    return Number.isFinite(n) ? n : 0;
  };
  const apply = (n: number): void => {
    input.value = String(n);
    opts.onChange(n);
  };
  minus.addEventListener("click", () => apply(Math.max(opts.min, read() - 1)));
  plus.addEventListener("click", () => apply(Math.min(opts.max, read() + 1)));
  input.addEventListener("input", () => opts.onChange(read()));
  const control = h("div", { class: "stepper" }, minus, input, plus);
  const root = h("div", { class: "field stepper-field" }, label, opts.hint ? h("p", { class: "field__hint" }, opts.hint) : null, control);
  let errorEl: HTMLElement | null = null;
  return {
    root,
    input,
    setError(message) {
      errorEl?.remove();
      errorEl = null;
      if (message) {
        errorEl = h("p", { class: "inline-error", id: errorId }, message);
        append(root, errorEl);
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", errorId);
      } else {
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
      }
    },
    setValue(value) {
      input.value = String(value);
    },
  };
}
