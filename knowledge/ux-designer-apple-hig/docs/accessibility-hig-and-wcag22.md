# Accessibility: Apple HIG + WCAG 2.2

Sources (read 2026-11-30): https://developer.apple.com/design/human-interface-guidelines/accessibility · https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ · https://playwright.dev/docs/accessibility-testing

## HIG (numbers to design with)

- **Hit targets (iOS):** default **44×44 pt**, minimum **28×28 pt**.
- **Contrast:** text up to 17 pt **4.5:1**; 18 pt or bold **3:1**.
- **Text size:** let people enlarge text by **at least 200%** (Dynamic Type, or `rem` on the web).
- **Don't rely on color alone:** add shapes, icons or labels.
- **VoiceOver:** label every element meaningfully.
- **Reduce Motion:** cut automatic and repeating animation; use fades instead of x/y/z slides; avoid animating into and out of blurs.
- **Simple gestures** for common actions; avoid custom multi-finger gestures.

## WCAG 2.2: what's new

| SC | Level | Our design rule |
|---|---|---|
| 2.4.11 Focus Not Obscured (Minimum) | AA | The glass Pay bar and tab bar never cover the focused field |
| 2.4.12 Focus Not Obscured (Enhanced) | AAA | Aim for fully visible focus |
| 2.4.13 Focus Appearance | AAA | 3 px focus ring, 3:1 contrast |
| 2.5.7 Dragging Movements | AA | Sheets close with a button too; the date strip has arrows |
| 2.5.8 Target Size (Minimum) | AA | ≥ 24×24 CSS px; we use 44 |
| 3.2.6 Consistent Help | A | "Contact Daniella" in the same place everywhere |
| 3.3.7 Redundant Entry | A | Review step and questionnaire prefill earlier answers |
| 3.3.8 Accessible Authentication (Minimum) | AA | Console login allows paste and password managers |
| 3.3.9 Accessible Authentication (Enhanced) | AAA | — |
| 4.1.1 Parsing | — | Removed in 2.2 |

## Verification

`02-review-and-deposit-step.html` in this folder is **identical** to `knowledge/qa-engineer/examples/fixtures/review-and-deposit.html`. That page passes the Playwright + axe scan with tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` (0 violations), plus the target-size and offline tests. Automated scans can't catch everything, so VoiceOver and TalkBack passes are still required.
