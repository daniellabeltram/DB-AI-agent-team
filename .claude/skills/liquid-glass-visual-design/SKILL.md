---
name: liquid-glass-visual-design
description: The PhotobookingTeam visual language inspired by Apple's Liquid Glass - translucent layered materials on the web (backdrop-filter with solid fallbacks), design tokens in CSS custom properties, type, color, radii, depth and motion, all within accessibility limits. Use when creating or reviewing visual design, tokens, components' look, icons or motion.
user-invocable: false
---

# Liquid Glass-style visual design and tokens (S19)

Owner: `ui-designer-apple-liquid-glass` (Sable). Shared by `ux-designer-apple-hig` and `frontend-engineer`.

Liquid Glass is Apple's translucent, light-refracting design language. We take its **feel** (layered, luminous, rounded, content-first) using standard CSS. No Apple trademarks, icons (SF Symbols) or proprietary fonts are shipped.

## Materials

```css
.glass {
  background: var(--glass-fill);                 /* e.g. rgb(255 255 255 / 0.55) */
  backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%);
  border: 1px solid var(--glass-stroke);          /* thin light edge */
  box-shadow: var(--shadow-float);
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .glass { background: var(--surface-solid); }
}
@media (prefers-reduced-transparency: reduce) { .glass { background: var(--surface-solid); backdrop-filter: none; } }
@media (prefers-contrast: more) { .glass { background: var(--surface-solid); border-color: var(--text-primary); } }
```

Glass goes on **controls and bars that float over content** (tab bar, toolbars, sheets, the score badge over the hero photo). Use it sparingly: never glass on glass, and never for long text.

## Tokens (`src/styles/tokens.css`), light and dark

- Color: warm "golden hour" accent (`--accent` amber/gold), deep twilight blue for blue hour, neutral surfaces. Score colors (great / good / fair / poor) always come **with a text label**.
- Type: `-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif`. Sizes in `rem`: 34 / 28 / 22 / 17 (body) / 15 / 13. Line height 1.3–1.5. Scales with the user's text size.
- Radii: 12 (controls), 20 (cards), 28 (sheets), full (pills). Spacing: 4-pt grid (4, 8, 12, 16, 24, 32).
- Depth: `--shadow-float` and `--shadow-raised`; at most 3 elevation levels.
- Dark mode: `prefers-color-scheme: dark` with tuned glass fill (`rgb(30 30 32 / 0.55)`).

## Accessibility limits (non-negotiable)

- Text contrast **≥ 4.5:1** (large text 3:1) measured on the **worst-case background behind the glass**. If you can't guarantee it, add a solid scrim.
- UI component and focus indicator contrast ≥ 3:1; a visible `:focus-visible` ring that is never hidden by glass bars.
- Targets ≥ 44×44 px for primary controls (minimum 24×24).
- Motion: subtle (150–300 ms, ease-out); none under `prefers-reduced-motion: reduce`. No parallax-only meaning.

## Performance

`backdrop-filter` is costly on mid-range Android. Limit it to a few fixed-size elements, avoid animating blurred layers, and test on a low-end device profile (the `mobile-performance` skill).

## Deliverables

`tokens.css`, a component visual spec (`docs/design/components.md`: Button, SegmentedControl, Card, Sheet, TabBar, ScoreBadge, GoldenHourCard, Field), icon guidance (simple line icons, an open-source set), and the PWA icons (192, 512, maskable, apple-touch 180, no transparency).
