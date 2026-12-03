// Light/dark switch. data-theme="light"|"dark" on <html> = the user's choice; no attribute = follow the system.
// The choice is kept in localStorage ("pb-theme"); every storage call is in try/catch so the page works without it.
// public/theme-init.js applies a saved choice before first paint (keep both in step).
import { h } from "./dom";
import { UI } from "./ui-text";

export type ThemeChoice = "light" | "dark";
export const THEME_KEY = "pb-theme";
export const THEME_COLORS: Readonly<Record<ThemeChoice, string>> = { light: "#faf6ee", dark: "#131b17" };

const SVG_NS = "http://www.w3.org/2000/svg";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function readStoredTheme(): ThemeChoice | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(t: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* the choice lasts for this visit only */
  }
}

function systemPrefersDark(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

/** The theme in effect: the explicit choice, else the system's. */
export function resolveTheme(): ThemeChoice {
  const chosen = document.documentElement.getAttribute("data-theme");
  if (chosen === "light" || chosen === "dark") return chosen;
  return systemPrefersDark() ? "dark" : "light";
}

const originals = new WeakMap<Element, { content: string | null; media: string | null }>();

/** Apply a choice (or null = follow the system) to <html> and to <meta name="theme-color">. */
export function applyTheme(choice: ThemeChoice | null): void {
  const root = document.documentElement;
  if (choice) root.setAttribute("data-theme", choice);
  else root.removeAttribute("data-theme");
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    if (!originals.has(meta)) originals.set(meta, { content: meta.getAttribute("content"), media: meta.getAttribute("media") });
    const orig = originals.get(meta);
    if (choice) {
      meta.removeAttribute("media");
      meta.setAttribute("content", THEME_COLORS[choice]);
    } else if (orig) {
      if (orig.media !== null) meta.setAttribute("media", orig.media);
      if (orig.content !== null) meta.setAttribute("content", orig.content);
    }
  }
}

/** Apply the saved choice at start-up (theme-init.js usually did already). */
export function initTheme(): void {
  const saved = readStoredTheme();
  if (saved) applyTheme(saved);
}

function icon(dark: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  for (const [k, v] of Object.entries({
    class: "theme-toggle__icon", viewBox: "0 0 24 24", width: "24", height: "24", fill: "none", stroke: "currentColor",
    "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false",
  })) svg.setAttribute(k, v);
  const add = (tag: string, attrs: Record<string, string>): void => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  };
  if (dark) {
    // Dark is active: show the sun (tap for light).
    add("circle", { cx: "12", cy: "12", r: "4" });
    add("path", { d: "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" });
  } else {
    // Light is active: show the moon (tap for dark).
    add("path", { d: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" });
  }
  return svg;
}

/** The header switch. Accessible name "Dark mode"; aria-pressed is true while dark is in effect. */
export function createThemeToggle(): HTMLButtonElement {
  const button = h("button", { type: "button", class: "theme-toggle" });
  let shownDark: boolean | null = null;
  const sync = (): void => {
    const dark = resolveTheme() === "dark";
    button.setAttribute("aria-pressed", String(dark));
    if (dark === shownDark) return;
    shownDark = dark;
    button.replaceChildren(icon(dark), h("span", { class: "visually-hidden" }, UI.themeToggle));
  };
  sync();
  button.addEventListener("click", () => {
    const next: ThemeChoice = resolveTheme() === "dark" ? "light" : "dark";
    writeStoredTheme(next);
    applyTheme(next);
    sync();
  });
  try {
    if (typeof matchMedia === "function") {
      matchMedia(DARK_QUERY).addEventListener("change", () => {
        if (!document.documentElement.hasAttribute("data-theme")) sync();
      });
    }
  } catch {
    /* no system updates */
  }
  return button;
}
