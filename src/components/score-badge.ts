// ScoreBadge: icon (from CSS), text label and number. Never color alone (G7).
import type { ScoreLabel } from "../lib/score";
import { h } from "./dom";

export function scoreBadge(value: number, label: ScoreLabel): HTMLElement {
  return h(
    "span",
    { class: `score-badge score-badge--${label.toLowerCase()}`, "data-score": String(value) },
    h("span", { class: "score-badge__label" }, label),
    h("span", { class: "score-badge__value" }, `${value}/100`),
  );
}
