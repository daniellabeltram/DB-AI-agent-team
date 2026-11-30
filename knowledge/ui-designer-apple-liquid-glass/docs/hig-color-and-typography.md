# Apple HIG: Color and Typography

Sources (read 2026-11-30): https://developer.apple.com/design/human-interface-guidelines/color · https://developer.apple.com/design/human-interface-guidelines/typography · https://developer.apple.com/design/human-interface-guidelines/accessibility

## Color (HIG best practices)

- **Don't use the same color to mean different things** (e.g. brand color for both interactive and non-interactive text).
- Make colors work in **light, dark and increased-contrast** contexts. Custom colors need light and dark variants plus an increased-contrast option. Provide both appearances even in a single-mode app, so Liquid Glass can adapt.
- **Test under different lighting.** Colors look darker and more muted in bright surroundings. Our clients check the app outdoors in Florida sun, so this matters.
- **Don't rely on color alone** to differentiate objects, show interactivity or carry essential information: add text labels or shapes. (Our score badge always says "Great · 86/100".)
- Consider how translucency and artwork affect nearby colors.
- **Apply color sparingly to Liquid Glass.** Reserve it for status indicators or primary actions, and put the accent on the **background** of a prominent button (like Done) rather than on its text. Don't color the background of multiple controls.
- With colorful backgrounds or rich media (our photos), prefer a **monochromatic** look for toolbars and tab bars.

## Typography

- iOS/iPadOS default text size **17 pt**, minimum **11 pt**. Avoid **Ultralight, Thin and Light** weights; prefer Regular, Medium, Semibold or Bold.
- Keep hierarchy when people change text size. Minimize the number of typefaces.
- Support Dynamic Type (web: `rem` sizes and no fixed heights). Keep truncation minimal at large sizes, and stack layouts when text grows.
- iOS "Large" defaults (pt, leading): Large Title 34/41 · Title 1 28/34 · Title 2 22/28 · Title 3 20/25 · Headline 17/22 semibold · **Body 17/22** · Callout 16/21 · Subhead 15/20 · Footnote 13/18 · Caption 1 12/16 · Caption 2 11/13.

## Accessibility numbers (HIG Accessibility)

- Contrast (WCAG AA values): text up to 17 pt **4.5:1**; 18 pt or bold **3:1**.
- Hit targets on iOS: **default 44×44 pt, minimum 28×28 pt**.
- Allow enlarging text by **at least 200%**.
- **Reduce Motion:** cut automatic and repetitive animation; replace x/y/z transitions with fades; **avoid animating into and out of blurs**.
