// Worked example 2: prove the tokens are legible. WCAG contrast (4.5:1 text ≤ 17 pt, 3:1 large/bold and UI),
// the same thresholds Apple's HIG Accessibility page lists. Text on glass is checked against the WORST
// background that can sit behind the glass (a white sky and a black night photo), after compositing the fill.
// Run: node knowledge/ui-designer-apple-liquid-glass/examples/02-contrast-check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("./01-tokens.css", import.meta.url), "utf8");
const [light, dark] = css.split("@media (prefers-color-scheme: dark)");
const tokens = (block) => Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const L = tokens(light), D = { ...L, ...tokens(dark) };

function rgba(v) {
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(v);
  if (m) return [+m[1], +m[2], +m[3], +m[4]];
  throw new Error(`unsupported color ${v}`);
}
const over = (top, bottom) => top.slice(0, 3).map((c, i) => c * top[3] + bottom[i] * (1 - top[3])).concat(1);
const lum = ([r, g, b]) => [r, g, b].map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
  .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const WORST_BACKGROUNDS = { "white sky": [255, 255, 255, 1], "black night": [0, 0, 0, 1], "golden sunset": [255, 179, 71, 1] };
const rows = [];
function check(theme, T, fg, bg, min, note) {
  const r = ratio(rgba(T[fg]), rgba(T[bg]));
  rows.push([theme, `${fg} on ${bg}`, r.toFixed(2), min, note]);
  assert.ok(r >= min, `${theme}: ${fg} on ${bg} = ${r.toFixed(2)} < ${min}`);
}
for (const [theme, T] of [["light", L], ["dark", D]]) {
  check(theme, T, "text-primary", "bg", 4.5, "body text");
  check(theme, T, "text-secondary", "bg", 4.5, "secondary text");
  check(theme, T, "text-primary", "surface", 4.5, "cards");
  check(theme, T, "on-accent", "accent", 4.5, "Pay button label");
  check(theme, T, "focus", "bg", 3, "focus ring (UI)");
  for (const [name, bgc] of Object.entries(WORST_BACKGROUNDS)) {
    const behind = over(rgba(T["glass-fill"]), bgc); // what the eye sees through the glass (ignoring blur)
    for (const [fg, min, note] of [["text-primary", 4.5, "tab bar / sheet"], ["text-secondary", 4.5, "secondary text on glass"], ["focus", 3, "focus ring over glass"]]) {
      const r = ratio(rgba(T[fg]), behind);
      rows.push([theme, `${fg} on glass over ${name}`, r.toFixed(2), min, note]);
      assert.ok(r >= min, `${theme}: ${fg} on glass over ${name} = ${r.toFixed(2)} < ${min}`);
    }
  }
}
for (const s of ["score-great", "score-good", "score-fair", "score-poor"]) check("light", L, "on-accent", s, 4.5, "score badge (white label)");

console.table(rows.map(([theme, pair, r, min, note]) => ({ theme, pair, ratio: r, min, note })));
console.log("All token pairs meet WCAG AA, including text on glass over the worst backgrounds.");
