// GoldenHourCard: golden window, arrive-by, sunrise and sunset, score badge, reasons, confidence, attribution.
// States: idle, loading (skeleton, aria-busy), result, error. One polite sentence is announced per result.
import { getForecast, type ForecastResult } from "../api";
import { COPY, reasonsOrAllClear, scoreLabelText } from "../content/copy";
import type { ForecastResponse, ForecastSun } from "../lib/contracts";
import { daysBetween, FORECAST_LAST_OFFSET_DAYS, ARRIVE_EARLY_MINUTES, sunSummary, sunTimes, todayInFlorida } from "../lib/golden-hour";
import { getLocation, type LocationId } from "../lib/locations";
import { announce, append, clear, h, liveRegion } from "./dom";
import { isOnline } from "./connectivity";
import { scoreBadge } from "./score-badge";
import { openSheet } from "./sheet";
import { agoText, clockFromLocal, dateLabel, minusMinutes, UI } from "./ui-text";
import { locationName } from "../content/copy";

export const DEBOUNCE_MS = 300;

export interface CardOptions {
  /** Show the "Why this score?" button (planner). */
  explain?: boolean;
  /** Show the east-facing beach hint (when the time of day is the evening). */
  beachHint?: () => boolean;
  /** Text for the idle state. Default: the booking hint. */
  idleText?: string;
  /** Called with the score the client saw, or null when none was shown. */
  onScore?: (score: number | null) => void;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

export interface GoldenHourCard {
  root: HTMLElement;
  /** Debounced (300 ms). Pass null for either to go back to the idle state. */
  update(location: LocationId | "" | null, date: string | null): void;
  /** No debounce. */
  refresh(): void;
  destroy(): void;
}

/** The sentence announced once per result, e.g. "Key Biscayne, Mon Dec 21: Great light expected. Golden hour 5:01 to 5:51 PM. Score 86 of 100." */
export function resultSentence(place: string, ymd: string, sun: ForecastSun, score: ForecastResponse["score"]): string {
  const start = clockFromLocal(sun.goldenStart);
  const end = clockFromLocal(sun.goldenEnd);
  const light = score ? `${scoreLabelText(score.label)}. ` : "";
  const tail = score ? ` Score ${score.value} of 100.` : "";
  return `${place}, ${dateLabel(ymd)}: ${light}Golden hour ${start} to ${end}.${tail}`;
}

export function createGoldenHourCard(options: CardOptions = {}): GoldenHourCard {
  const now = options.now ?? ((): Date => new Date());
  const body = h("div", { class: "golden__body" });
  const status = liveRegion();
  const root = h("section", { class: "card card--golden golden", "aria-label": UI.goldenHourLabel }, body, status);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | null = null;
  let seq = 0;
  let current: { location: LocationId; date: string } | null = null;

  const attribution = (): HTMLElement =>
    h("p", { class: "text-footnote text-secondary golden__attribution" }, h("a", { href: COPY.planner.attributionUrl, rel: "noopener" }, COPY.planner.attribution));

  const showIdle = (): void => {
    controller?.abort();
    seq += 1;
    root.removeAttribute("aria-busy");
    clear(body);
    append(body, h("p", { class: "golden__hint text-secondary" }, options.idleText ?? UI.goldenHint));
    options.onScore?.(null);
  };

  const showLoading = (): void => {
    root.setAttribute("aria-busy", "true");
    clear(body);
    append(body, h("span", { class: "skeleton golden__skeleton", "aria-hidden": "true" }), h("p", { class: "visually-hidden" }, COPY.planner.loading));
  };

  const timesBlock = (loc: LocationId, date: string, sun: ForecastSun): HTMLElement => {
    const start = clockFromLocal(sun.goldenStart);
    const end = clockFromLocal(sun.goldenEnd);
    const arrive = clockFromLocal(minusMinutes(sun.goldenStart, ARRIVE_EARLY_MINUTES));
    return h(
      "div",
      { class: "stack stack--tight" },
      h("h3", { class: "golden__title" }, `${locationName(loc)} · ${dateLabel(date)}`),
      h("p", { class: "golden__window" }, h("strong", {}, `${UI.goldenHourLabel} ${start}–${end}`)),
      h("p", { class: "golden__arrive" }, `${UI.arriveByLabel} ${arrive}`),
      h("p", { class: "text-secondary" }, `${UI.sunriseLabel} ${clockFromLocal(sun.sunrise)} · ${UI.sunsetLabel} ${clockFromLocal(sun.sunset)}`),
    );
  };

  const render = (loc: LocationId, date: string, sun: ForecastSun, data: ForecastResponse | null, notes: { error?: string; cachedAt?: number | null; noForecast?: boolean; retry?: boolean }): void => {
    root.removeAttribute("aria-busy");
    clear(body);
    append(body, timesBlock(loc, date, sun));
    const score = data?.score ?? null;
    if (score) {
      append(
        body,
        h("div", { class: "golden__score stack stack--tight" }, scoreBadge(score.value, score.label), h("p", { class: "golden__label" }, scoreLabelText(score.label))),
        h("ul", { class: "golden__reasons" }, ...reasonsOrAllClear(score.reasons).map((r) => h("li", {}, r))),
      );
      if (score.label === "Poor") append(body, h("p", { class: "banner banner--info" }, UI.sunriseOnly));
    }
    const level = data?.confidence.level;
    if (level && level !== "none") append(body, h("p", { class: "text-secondary text-footnote" }, COPY.confidence[level]));
    if (notes.noForecast) append(body, h("p", { class: "golden__note" }, COPY.planner.noForecast));
    if (notes.error) {
      const retry = h("button", { type: "button", class: "btn btn--secondary" }, UI.retry);
      retry.addEventListener("click", () => refresh());
      append(body, h("div", { class: "stack stack--tight" }, h("p", { class: "golden__note", role: "status" }, notes.error), notes.retry === false ? null : retry));
    }
    if (notes.cachedAt) append(body, h("p", { class: "text-footnote text-secondary" }, UI.updatedAgo(agoText(now().getTime() - notes.cachedAt))));
    if (options.beachHint?.() && getLocation(loc)?.beach) append(body, h("p", { class: "text-secondary" }, COPY.planner.beachSunsetHint));
    if (options.explain && score) {
      const why = h("button", { type: "button", class: "btn btn--secondary" }, UI.whyScore);
      why.addEventListener("click", () =>
        openSheet({
          title: UI.planner.sheetTitle,
          opener: why,
          body: [h("ul", {}, ...reasonsOrAllClear(score.reasons).map((r) => h("li", {}, r))), h("p", { class: "text-secondary" }, COPY.planner.scoreExplainer)],
        }),
      );
      append(body, why);
    }
    append(body, attribution());
    announce(status, resultSentence(locationName(loc), date, sun, score));
    options.onScore?.(score ? score.value : null);
  };

  const localSun = (loc: LocationId, date: string): ForecastSun | null => {
    const place = getLocation(loc);
    if (!place) return null;
    return sunSummary(sunTimes(date, place.lat, place.lon));
  };

  const load = async (loc: LocationId, date: string): Promise<void> => {
    controller?.abort();
    controller = new AbortController();
    const mine = (seq += 1);
    const lead = daysBetween(todayInFlorida(now()), date);
    if (lead < 0) {
      showIdle();
      return;
    }
    if (lead > FORECAST_LAST_OFFSET_DAYS) {
      const sun = localSun(loc, date);
      if (!sun) return showIdle();
      render(loc, date, sun, null, { noForecast: true });
      return;
    }
    showLoading();
    const result: ForecastResult = await getForecast(loc, date, { signal: controller.signal, ...(options.fetchFn ? { fetchFn: options.fetchFn } : {}) });
    if (mine !== seq) return; // a newer request replaced this one
    if (result.kind === "ok") {
      // A beyond-window answer arrives as score null; show times and the no-forecast note.
      render(loc, date, result.data.sun, result.data, {
        cachedAt: result.cachedAt && now().getTime() - result.cachedAt > 60_000 ? result.cachedAt : null,
        noForecast: result.data.score === null,
      });
      return;
    }
    const sun = result.sun ?? localSun(loc, date);
    if (!sun) return showIdle();
    const offline = !isOnline();
    render(loc, date, sun, null, { error: offline ? UI.forecastNeedsConnection : UI.forecastFailed, retry: !offline });
  };

  const refresh = (): void => {
    if (!current) return showIdle();
    void load(current.location, current.date);
  };

  showIdle();

  return {
    root,
    update(location, date) {
      clearTimeout(timer);
      if (!location || !date || !getLocation(location)) {
        current = null;
        showIdle();
        return;
      }
      current = { location, date };
      timer = setTimeout(refresh, DEBOUNCE_MS);
    },
    refresh,
    destroy() {
      clearTimeout(timer);
      controller?.abort();
      seq += 1;
    },
  };
}
