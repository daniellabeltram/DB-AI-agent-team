// Planner: pick a location and a date (today to today + 15, Florida time) and see the light.
import { COPY, LOCATION_COPY } from "../content/copy";
import { append, h } from "../components/dom";
import { createField } from "../components/field";
import { createGoldenHourCard } from "../components/golden-hour-card";
import { dateLabelLong, pageTitle, UI } from "../components/ui-text";
import { FORECAST_LAST_OFFSET_DAYS, addDays, isValidYmd, todayInFlorida } from "../lib/golden-hour";
import { LOCATION_IDS, isLocationId, type LocationId } from "../lib/locations";
import type { PageContext, PageHandle } from "./context";

export function renderPlanner(ctx: PageContext): PageHandle {
  document.title = pageTitle(UI.planner.h1);
  const today = todayInFlorida(new Date());
  const max = addDays(today, FORECAST_LAST_OFFSET_DAYS);
  const qLoc = ctx.query.get("location");
  const qDate = ctx.query.get("date");
  let location: LocationId | "" = isLocationId(qLoc) ? qLoc : "";
  let date = qDate && isValidYmd(qDate) && qDate >= today && qDate <= max ? qDate : "";

  const card = createGoldenHourCard({ explain: true, idleText: UI.planner.empty });
  const bookLink = h("a", { class: "btn btn--primary btn--block", href: "/book", "data-link": "" }, UI.planner.bookThisDay);
  bookLink.hidden = true;

  const sync = (): void => {
    card.update(location === "" ? null : location, date === "" ? null : date);
    if (location && date) {
      bookLink.href = `/book?${new URLSearchParams({ location, date }).toString()}`;
      bookLink.hidden = false;
    } else bookLink.hidden = true;
  };

  const place = createField({
    name: "location",
    label: UI.planner.location,
    need: "none",
    value: location,
    options: [{ value: "", label: UI.planner.selectPlaceholder }, ...LOCATION_IDS.map((id) => ({ value: id, label: LOCATION_COPY[id].name }))],
    onInput: (v) => {
      location = isLocationId(v) ? v : "";
      sync();
    },
  });
  const day = createField({
    name: "date",
    label: UI.planner.date,
    type: "date",
    min: today,
    max,
    value: date,
    onInput: (v) => {
      if (v === "") {
        date = "";
        day.setError(null);
      } else if (isValidYmd(v) && v >= today && v <= max) {
        date = v;
        day.setError(null);
      } else {
        date = "";
        day.setError(UI.dateRange(dateLabelLong(today), dateLabelLong(max)));
      }
      sync();
    },
  });

  append(
    ctx.shell.main,
    h(
      "div",
      { class: "stack" },
      h("h1", { tabindex: "-1", id: "page-title" }, UI.planner.h1),
      h("p", { class: "text-secondary" }, COPY.planner.subtitle),
      place.root,
      day.root,
      card.root,
      bookLink,
    ),
  );
  sync();
  return { cleanup: () => card.destroy() };
}
