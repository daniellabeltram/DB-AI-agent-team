# Apple HIG: Materials and Liquid Glass

Source: https://developer.apple.com/design/human-interface-guidelines/materials (read 2026-11-30)

- **Liquid Glass** is "a dynamic material that unifies the design language across Apple platforms." It forms **a distinct functional layer for controls and navigation** (tab bars, sidebars) that **floats above the content layer**. Content can scroll and peek through underneath while controls stay legible.
- **Don't use Liquid Glass in the content layer.** It works best as a clear distinction between interactive elements and content. Use **standard materials** for content-layer elements such as app backgrounds. (Exception: transient controls like sliders and toggles take on glass while active.)
- **Use Liquid Glass effects sparingly.** Overusing it in custom controls distracts from content; limit it to the most important functional elements.
- **Two variants:**
  - **regular**: blurs and adjusts the luminosity of background content to keep text legible. Most system components use it. Use it when background content could hurt legibility, or for text-heavy components (alerts, sidebars, popovers).
  - **clear**: highly translucent, for components over **visually rich media** (photos, video). Consider a **dark dimming layer of 35% opacity** behind it when the underlying content is bright.
- System settings change how both variants look: people's preferred Liquid Glass look, **Reduce Transparency** and **Increase Contrast**.
- **Standard materials:** choose by semantic meaning, not by apparent color. Use **vibrant colors on top of materials**. Thicker (more opaque) materials give better contrast for fine text; thinner ones keep more context visible.

## How we translate it to the web

| HIG | Web (our tokens) |
|---|---|
| Glass only on the control/navigation layer | `.glass` on the tab bar, bottom Pay bar, sheets and the score badge over a hero photo. **Never** on cards or forms |
| Regular variant | `--glass-fill` at 0.72 alpha in light mode and **≥ 0.8 in dark mode** (`src/styles/tokens.css`) + `backdrop-filter: blur(20px) saturate(160%)` |
| Clear variant over photos | Lower alpha only with `--glass-dim-over-bright` (35% black) behind it |
| Reduce Transparency / Increase Contrast | `prefers-reduced-transparency` / `prefers-contrast: more` → `--surface-solid` |
| Legibility | `examples/02-contrast-check.mjs` checks text on glass over a white sky, a black night photo and a golden sunset |
