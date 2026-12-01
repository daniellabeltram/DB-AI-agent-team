# CSS for glass: `backdrop-filter` and `prefers-reduced-transparency`

Sources (read 2026-11-30): https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter · https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-transparency

## `backdrop-filter` (MDN)

- "Lets you apply graphical effects such as blurring or color shifting to the area **behind** an element." Examples: `backdrop-filter: blur(2px);`, `backdrop-filter: saturate(80%);`.
- The element or its background **must be transparent or partially transparent** to see the effect.
- **Baseline 2024, "newly available"**: works in the latest browsers since September 2024, but **might not work on older devices or browsers**. So: keep the `-webkit-` prefix for older Safari, and use `@supports` to fall back to a solid surface.

## `prefers-reduced-transparency` (MDN)

- Detects whether the user asked the device to **reduce transparent or translucent effects**. Values: `no-preference`, `reduce`.
- **Experimental**, with limited support: Chrome/Edge 118+, Chrome Android 118+, Samsung Internet 25+, Opera. **Not Safari, not iOS Safari, not Firefox.**
- Consequence: on iPhone we **can't detect** Reduce Transparency from CSS. So the **default glass must already be legible** (light 0.72 fill; **dark fill alpha ≥ 0.8**, because at 0.72 the dark focus ring and secondary text fail over a white sky; verified by `examples/02-contrast-check.mjs` and, as built, `tests/unit/contrast.test.ts` on `src/styles/tokens.css`), rather than relying on the media query to rescue it. Also honor `prefers-contrast: more`.

```css
.glass { background: var(--glass-fill); -webkit-backdrop-filter: blur(20px) saturate(160%); backdrop-filter: blur(20px) saturate(160%); }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .glass { background: var(--surface-solid); } }
@media (prefers-reduced-transparency: reduce) { .glass { background: var(--surface-solid); backdrop-filter: none; } }
```

Performance: blur is costly on mid-range Android. Use it on a few fixed-size elements, and never animate blurred layers (HIG Reduce Motion also says to avoid animating into and out of blurs).
