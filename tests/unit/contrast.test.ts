// WCAG contrast checks computed from the REAL token values in src/styles/tokens.css.
// The file is parsed at test time, so changing a token that breaks a pair fails this test.
// Glass pairs are checked against the worst backdrops that can sit behind it (white sky, black night,
// golden sunset, mid grey, twilight). Blur only averages colors inside that range, so the extremes bound it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type RGBA = readonly [number, number, number, number];
type TokenMap = Record<string, string>;

const DARK_MARKER = "@media (prefers-color-scheme: dark)";

function readStyle(name: string): string {
  return readFileSync(new URL(`../../src/styles/${name}`, import.meta.url), "utf8");
}
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}
function declarations(block: string): TokenMap {
  const out: TokenMap = {};
  for (const m of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const key = m[1];
    const value = m[2];
    if (key !== undefined && value !== undefined) out[key] = value.trim();
  }
  return out;
}

const tokensCss = stripComments(readStyle("tokens.css"));
const baseCss = stripComments(readStyle("base.css"));
const darkAt = tokensCss.indexOf(DARK_MARKER);
const LIGHT_ONLY = declarations(darkAt === -1 ? tokensCss : tokensCss.slice(0, darkAt));
const DARK_ONLY: TokenMap = darkAt === -1 ? {} : declarations(tokensCss.slice(darkAt + DARK_MARKER.length));
const LIGHT: TokenMap = LIGHT_ONLY;
const DARK: TokenMap = { ...LIGHT_ONLY, ...DARK_ONLY };

function parseColor(value: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex?.[1] !== undefined) {
    const h = hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const fn = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(value);
  if (fn?.[1] !== undefined && fn[2] !== undefined && fn[3] !== undefined) {
    return [Number(fn[1]), Number(fn[2]), Number(fn[3]), fn[4] === undefined ? 1 : Number(fn[4])];
  }
  throw new Error(`Unsupported color value "${value}" (use #rrggbb or rgb(r g b / a))`);
}
function tokenColor(theme: TokenMap, name: string): RGBA {
  const value = theme[name];
  if (value === undefined) throw new Error(`Token --${name} is missing from tokens.css`);
  return parseColor(value);
}
/** Composite a (possibly translucent) top color over an opaque bottom color. */
function over(top: RGBA, bottom: RGBA): RGBA {
  const a = top[3];
  return [
    top[0] * a + bottom[0] * (1 - a),
    top[1] * a + bottom[1] * (1 - a),
    top[2] * a + bottom[2] * (1 - a),
    1,
  ];
}
function luminance(c: RGBA): number {
  const [r, g, b] = [c[0], c[1], c[2]].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: RGBA, b: RGBA): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const BACKDROPS: ReadonlyArray<readonly [string, RGBA]> = [
  ["white sky", [255, 255, 255, 1]],
  ["black night", [0, 0, 0, 1]],
  ["golden sunset", [255, 179, 71, 1]],
  ["mid grey", [128, 128, 128, 1]],
  ["twilight blue", [31, 42, 55, 1]],
];

// [foreground, background, minimum ratio, why]: all on SOLID backgrounds (the fallback and content layer)
const SOLID_PAIRS: ReadonlyArray<readonly [string, string, number, string]> = [
  ["text-primary", "bg", 4.5, "body text on page"],
  ["text-primary", "surface", 4.5, "text on cards and inputs"],
  ["text-primary", "surface-solid", 4.5, "text on the glass fallback"],
  ["text-secondary", "bg", 4.5, "secondary text on page"],
  ["text-secondary", "surface", 4.5, "hints and meta on cards"],
  ["text-secondary", "surface-solid", 4.5, "secondary text on the glass fallback"],
  ["text-primary", "disabled-bg", 4.5, "segmented control track and hover"],
  ["text-disabled", "disabled-bg", 4.5, "disabled button label (kept readable)"],
  ["accent", "bg", 4.5, "links on page"],
  ["accent", "surface", 4.5, "links on cards"],
  ["accent", "disabled-bg", 3, "selected segment border on the track"],
  ["on-accent", "accent", 4.5, "primary button label"],
  ["on-twilight", "twilight", 4.5, "blue-hour panels"],
  ["error", "bg", 4.5, "inline error text on page"],
  ["error", "surface", 4.5, "inline error text on cards"],
  ["on-score", "score-great", 4.5, "score badge: Great"],
  ["on-score", "score-good", 4.5, "score badge: Good"],
  ["on-score", "score-fair", 4.5, "score badge: Fair"],
  ["on-score", "score-poor", 4.5, "score badge: Poor"],
  ["focus", "bg", 3, "focus ring on page"],
  ["focus", "surface", 3, "focus ring on cards"],
  ["focus", "surface-solid", 3, "focus ring on the glass fallback"],
  ["border", "bg", 3, "control boundary on page"],
  ["border", "surface", 3, "input and card boundary"],
  ["accent", "surface", 3, "selected card border"],
  ["error", "surface", 3, "invalid input border"],
  // Boutique palette (panel, eyebrow, photo-scrim tokens)
  ["eyebrow", "bg", 4.5, "small uppercase label on page"],
  ["eyebrow", "panel", 4.5, "small uppercase label on the testimonial band"],
  ["eyebrow", "surface-tint", 4.5, "small uppercase label on tinted cards"],
  ["text-primary", "panel", 4.5, "quote text on the panel band"],
  ["text-secondary", "panel", 4.5, "attribution and secondary text on the panel band"],
  ["border", "panel", 3, "control boundary on the panel band"],
  ["on-photo-ink", "on-photo-button", 4.5, "label of the cream button on a photo scrim"],
];

// Over glass: only these foregrounds are allowed on glass (never accent text)
const GLASS_PAIRS: ReadonlyArray<readonly [string, number, string]> = [
  ["text-primary", 4.5, "pay bar, toast, sheet text"],
  ["text-secondary", 4.5, "pay bar note"],
  ["focus", 3, "focus ring inside glass"],
];

describe("contrast helper", () => {
  it("matches known WCAG values", () => {
    expect(ratio([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21, 5);
    const grey = ratio(parseColor("#767676"), [255, 255, 255, 1]);
    expect(grey).toBeGreaterThan(4.5);
    expect(grey).toBeLessThan(4.6);
    expect(ratio(parseColor("#777777"), [255, 255, 255, 1])).toBeLessThan(4.5);
  });
  it("parses both color formats", () => {
    expect(parseColor("#ff8000")).toEqual([255, 128, 0, 1]);
    expect(parseColor("rgb(30 30 32 / 0.8)")).toEqual([30, 30, 32, 0.8]);
    expect(() => parseColor("var(--x)")).toThrow();
  });
});

describe("tokens.css structure", () => {
  it("has a light block and a dark block that overrides the colors it needs", () => {
    expect(darkAt).toBeGreaterThan(0);
    for (const name of [
      "bg", "surface", "surface-solid", "text-primary", "text-secondary", "text-disabled", "disabled-bg",
      "accent", "on-accent", "focus", "border", "error", "score-great", "score-good", "score-fair",
      "score-poor", "on-score", "glass-fill", "glass-stroke", "twilight", "panel", "eyebrow", "surface-tint",
    ]) {
      expect(DARK_ONLY[name], `dark block must override --${name}`).toBeDefined();
    }
  });
  it("keeps the system font stack, 4-pt spacing and 44px targets", () => {
    expect(LIGHT["font"]).toContain("system-ui");
    expect(LIGHT["font"]).not.toMatch(/@font-face|url\(/);
    expect(LIGHT["target-min"]).toBe("44px");
    for (const [name, px] of [["space-1", 4], ["space-2", 8], ["space-3", 12], ["space-4", 16], ["space-6", 24], ["space-8", 32]] as const) {
      expect(LIGHT[name]).toBe(`${px}px`);
    }
  });
  it("limits the blur radius for mid-range Android", () => {
    expect(parseInt(LIGHT["glass-blur"] ?? "999", 10)).toBeLessThanOrEqual(24);
    for (const m of baseCss.matchAll(/blur\((\d+)px\)/g)) {
      expect(Number(m[1])).toBeLessThanOrEqual(24);
    }
  });
});

for (const [themeName, theme] of [["light", LIGHT], ["dark", DARK]] as const) {
  describe(`contrast, ${themeName} theme`, () => {
    describe("solid backgrounds and the glass fallback", () => {
      for (const [fg, bg, min, why] of SOLID_PAIRS) {
        it(`--${fg} on --${bg} >= ${min}:1 (${why})`, () => {
          const r = ratio(tokenColor(theme, fg), tokenColor(theme, bg));
          expect(r, `${themeName}: ${fg} on ${bg} = ${r.toFixed(2)}`).toBeGreaterThanOrEqual(min);
        });
      }
    });

    describe("white text over a photo scrim (hero, call-to-action band)", () => {
      // Worst case: the photo behind the text is pure white. Only the plateau (--scrim-strong) carries text.
      it("--on-photo over --scrim-strong composited over white >= 4.5:1", () => {
        const scrim = tokenColor(theme, "scrim-strong");
        expect(scrim[3], "the scrim must be translucent, or the photo would not show").toBeLessThan(1);
        const behind = over(scrim, [255, 255, 255, 1]);
        const r = ratio(tokenColor(theme, "on-photo"), behind);
        expect(r, `${themeName}: white on scrim over white = ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      });
      it("the soft edge of the scrim is lighter than the plateau (so it is never used under text)", () => {
        expect(tokenColor(theme, "scrim-soft")[3]).toBeLessThan(tokenColor(theme, "scrim-strong")[3]);
      });
    });

    describe("over glass on the worst-case backdrops", () => {
      it("the glass fill is translucent but not too thin", () => {
        const alpha = tokenColor(theme, "glass-fill")[3];
        expect(alpha).toBeGreaterThanOrEqual(0.7);
        expect(alpha).toBeLessThan(1);
      });
      for (const [backdropName, backdrop] of BACKDROPS) {
        for (const [fg, min, why] of GLASS_PAIRS) {
          it(`--${fg} over glass over ${backdropName} >= ${min}:1 (${why})`, () => {
            const glass = over(tokenColor(theme, "glass-fill"), backdrop);
            const r = ratio(tokenColor(theme, fg), glass);
            expect(r, `${themeName}: ${fg} over glass over ${backdropName} = ${r.toFixed(2)}`).toBeGreaterThanOrEqual(min);
          });
        }
      }
    });
  });
}

describe("base.css guards (accessibility and performance rules stay in place)", () => {
  it("keeps the glass fallbacks", () => {
    expect(baseCss).toContain("@supports not ((backdrop-filter: blur(1px))");
    expect(baseCss).toContain("@media (prefers-reduced-transparency: reduce)");
    expect(baseCss).toContain("@media (prefers-contrast: more)");
    expect(baseCss).toContain("@media (prefers-reduced-motion: reduce)");
  });
  it("keeps a visible focus ring, safe areas and Pay-bar scroll padding", () => {
    expect(baseCss).toMatch(/:focus-visible\s*\{\s*outline:\s*3px solid var\(--focus\)/);
    expect(baseCss).toContain("env(safe-area-inset-bottom");
    expect(baseCss).toMatch(/scroll-padding-bottom:\s*calc\(var\(--pay-bar-height\)/);
  });
  it("keeps inputs at 16px or more and targets at 44px", () => {
    expect(baseCss).toMatch(/font:\s*400 max\(16px, 1rem\)/);
    expect(baseCss).toContain("min-height: var(--target-min)");
  });
  it("gives every score state a text-free shape cue and a non-color selected cue", () => {
    for (const state of ["great", "good", "fair", "poor"]) {
      expect(baseCss).toMatch(new RegExp(`\\.score-badge--${state}::before\\s*\\{\\s*content:`));
    }
    expect(baseCss).toMatch(/\.choice-card__input:checked \+ \.choice-card__body::before\s*\{\s*content:/);
  });
  it("never disables zoom or hides the focus outline", () => {
    expect(baseCss).not.toMatch(/outline:\s*(none|0)\b/);
    expect(baseCss).not.toContain("user-scalable");
  });
});
