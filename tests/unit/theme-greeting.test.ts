// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSignedInName, onSignedInNameChange, setSignedInName } from "../../src/components/greeting";
import { mountShell } from "../../src/components/layout";
import { applyTheme, createThemeToggle, readStoredTheme, THEME_COLORS } from "../../src/components/theme";

type Listener = () => void;
let systemDark = false;
let listeners: Listener[] = [];

function stubMatchMedia(): void {
  vi.stubGlobal("matchMedia", () => ({
    get matches() { return systemDark; },
    addEventListener: (_: string, fn: Listener) => listeners.push(fn),
    removeEventListener: () => undefined,
  }));
}

function metas(): HTMLMetaElement[] {
  return [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
}

beforeEach(() => {
  systemDark = false;
  listeners = [];
  document.head.replaceChildren();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-theme");
  document.head.insertAdjacentHTML("beforeend",
    '<meta name="theme-color" content="#f4f8fd" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0b1424" media="(prefers-color-scheme: dark)">');
  localStorage.clear();
  stubMatchMedia();
  setSignedInName(null);
});
afterEach(() => vi.unstubAllGlobals());

describe("theme toggle", () => {
  it("has a name, aria-pressed from the system, and an aria-hidden svg", () => {
    systemDark = true;
    const b = createThemeToggle();
    expect(b.textContent).toBe("Dark mode");
    expect(b.getAttribute("aria-pressed")).toBe("true");
    const svg = b.querySelector("svg.theme-toggle__icon");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(b.querySelector(".visually-hidden")?.textContent).toBe("Dark mode");
  });

  it("click sets data-theme, stores it, flips aria-pressed and the meta colors, and toggles back", () => {
    const b = createThemeToggle();
    expect(b.getAttribute("aria-pressed")).toBe("false");
    b.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("pb-theme")).toBe("dark");
    expect(b.getAttribute("aria-pressed")).toBe("true");
    expect(metas().map((m) => m.getAttribute("content"))).toEqual([THEME_COLORS.dark, THEME_COLORS.dark]);
    expect(metas().some((m) => m.hasAttribute("media"))).toBe(false);
    b.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(b.getAttribute("aria-pressed")).toBe("false");
    expect(metas()[0]?.getAttribute("content")).toBe(THEME_COLORS.light);
  });

  it("from a dark system, the first click chooses light", () => {
    systemDark = true;
    const b = createThemeToggle();
    b.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(b.getAttribute("aria-pressed")).toBe("false");
  });

  it("follows system changes when there is no choice, and ignores them after one", () => {
    const b = createThemeToggle();
    systemDark = true;
    listeners.forEach((f) => f());
    expect(b.getAttribute("aria-pressed")).toBe("true");
    b.click(); // explicit light
    systemDark = true;
    listeners.forEach((f) => f());
    expect(b.getAttribute("aria-pressed")).toBe("false");
  });

  it("applyTheme(null) restores the original meta tags", () => {
    applyTheme("dark");
    applyTheme(null);
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(metas().map((m) => [m.getAttribute("content"), m.getAttribute("media")])).toEqual([
      ["#f4f8fd", "(prefers-color-scheme: light)"],
      ["#0b1424", "(prefers-color-scheme: dark)"],
    ]);
  });

  it("works when storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    });
    expect(readStoredTheme()).toBeNull();
    const b = createThemeToggle();
    expect(() => b.click()).not.toThrow();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("works when storage is absent and matchMedia is absent", () => {
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("matchMedia", undefined);
    const b = createThemeToggle();
    expect(b.getAttribute("aria-pressed")).toBe("false");
    expect(() => b.click()).not.toThrow();
    expect(b.getAttribute("aria-pressed")).toBe("true");
  });

  it("ignores a bad stored value", () => {
    localStorage.setItem("pb-theme", "purple");
    expect(readStoredTheme()).toBeNull();
  });

  it("is in the shell header after the brand", () => {
    const app = document.createElement("div");
    document.body.append(app);
    mountShell(app);
    const header = app.querySelector("header")!;
    expect(header.children[0]?.className).toBe("site-header__brand");
    expect(header.querySelector("button.theme-toggle")).not.toBeNull();
  });
});

describe("header greeting", () => {
  function shell(): HTMLAnchorElement {
    const app = document.createElement("div");
    document.body.append(app);
    mountShell(app);
    return app.querySelector<HTMLAnchorElement>("a.site-header__greeting")!;
  }

  it("is hidden until a name is set, then shows Welcome, <bdi>name</bdi>, then hides on clear", () => {
    const a = shell();
    expect(a.hidden).toBe(true);
    setSignedInName("Ana");
    expect(a.hidden).toBe(false);
    expect(a.getAttribute("href")).toBe("/account");
    expect(a.hasAttribute("data-link")).toBe(true);
    expect(a.textContent).toBe("Welcome, Ana");
    expect(a.querySelector("bdi")?.textContent).toBe("Ana");
    setSignedInName(null);
    expect(a.hidden).toBe(true);
    expect(a.textContent).toBe("");
  });

  it("shows a name already set before the shell mounts, and treats blank as none", () => {
    setSignedInName("Bo");
    expect(shell().textContent).toBe("Welcome, Bo");
    setSignedInName("   ");
    expect(getSignedInName()).toBeNull();
  });

  it("renders markup as text only and never touches the title", () => {
    document.title = "Home";
    const a = shell();
    setSignedInName("<script>alert(1)</script>");
    expect(a.querySelector("script")).toBeNull();
    expect(a.querySelector("bdi")?.textContent).toBe("<script>alert(1)</script>");
    expect(document.title).toBe("Home");
  });

  it("holds a long name as one text node", () => {
    const a = shell();
    const long = "A".repeat(200);
    setSignedInName(long);
    expect(a.querySelector("bdi")?.textContent).toBe(long);
  });

  it("notifies subscribers on change only, and can unsubscribe", () => {
    const fn = vi.fn();
    const off = onSignedInNameChange(fn);
    setSignedInName("Cy");
    setSignedInName("Cy");
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    setSignedInName(null);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
