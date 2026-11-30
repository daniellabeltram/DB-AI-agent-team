---
name: accessibility-wcag22
description: WCAG 2.2 AA requirements as they apply to PhotobookingTeam - forms, the booking wizard, score badges, live forecast and chat updates, focus, target size, dragging, consistent help, accessible authentication, zoom and motion - plus how to test with axe, VoiceOver and TalkBack. Use when designing, building or testing any UI.
user-invocable: false
---

# Accessibility, WCAG 2.2 AA (S20)

Owner: `ux-designer-apple-hig` (Wren). Shared by `mobile-pwa-expert`, `ui-designer-apple-liquid-glass`, `qa-engineer` and `frontend-engineer`.

Sources: https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ · `docs/05-testing-and-accessibility.md` §3.

## New in 2.2 (and how it applies here)

| SC | Level | Here |
|---|---|---|
| 2.4.11 Focus Not Obscured (Min) | AA | Sticky glass tab bar, install banner and sheets must not cover the focused element (`scroll-padding`) |
| 2.5.7 Dragging Movements | AA | Every swipe or drag (sheets, date strip) has a button alternative |
| 2.5.8 Target Size (Min) | AA | ≥ 24×24 CSS px (we aim for 44×44) |
| 3.2.6 Consistent Help | A | "Contact Daniella" in the same place on every page |
| 3.3.7 Redundant Entry | A | Questionnaire and review steps prefill earlier answers |
| 3.3.8 Accessible Authentication (Min) | AA | Console login allows paste and password managers; no puzzles |
| 4.1.1 Parsing | — | Removed in 2.2 |

## Core requirements

- `<html lang="en">`; one `<h1>` per view; landmarks (`header`, `nav`, `main`).
- Forms: a visible `<label>` for every input; radio groups in `<fieldset>`/`<legend>`; required/optional in text; errors next to the field (`aria-describedby`) **and** in a summary that gets focus on submit; keep the user's input.
- The native `<input type="date">` is preferred. A custom picker must be fully keyboard and screen-reader operable.
- Score: text label + number ("Great · 86/100") + icon. **Never color alone** (1.4.1). Contrast 4.5:1 for text, 3:1 for UI parts, including over glass.
- Live updates: forecast results announced via `aria-live="polite"` as one summary sentence. In console chat, the transcript is `role="log"`; announce "Reply complete", not each token.
- Focus: a visible `:focus-visible` ring; logical order; sheets and dialogs trap focus while open and return it on close; Esc closes.
- Zoom and reflow: no `maximum-scale` or `user-scalable=no`; works at 320 px and 200% text.
- Motion: honor `prefers-reduced-motion`; nothing flashes more than 3 times per second.
- Images: meaningful `alt`; decorative `alt=""`.
- The install prompt and iOS instructions are dismissible, reachable and don't trap focus.

## Testing

- Automated: `@axe-core/playwright` on every E2E page (0 serious or critical issues).
- Manual each release: VoiceOver on iPhone (Safari and standalone), TalkBack on Android, keyboard-only on desktop, 200% zoom, reduced motion, reduced transparency, dark mode.
- Report findings by SC number, severity, the steps to reproduce, and the fix.
