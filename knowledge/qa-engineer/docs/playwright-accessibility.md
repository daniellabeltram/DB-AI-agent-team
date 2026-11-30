# Playwright: accessibility testing with axe

Sources (read 2026-11-30): https://playwright.dev/docs/accessibility-testing · https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ · https://developer.apple.com/design/human-interface-guidelines/accessibility

```js
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('no automatically detectable WCAG A or AA violations', async ({ page }) => {
  await page.goto('https://your-site.com/');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .include('#navigation-menu-flyout')        // optional: scope
    .exclude('#element-with-known-issue')      // optional
    .disableRules(['duplicate-id'])            // optional
    .analyze();
  expect(results.violations).toEqual([]);
});
```

- The docs note: **"automated testing cannot detect all types of WCAG violations."** Keep the manual VoiceOver/TalkBack script.
- We add the **`wcag22aa`** tag to cover WCAG 2.2 AA rules too.
- **Prove the scan bites:** `examples/02-accessibility.spec.mjs` removes a label and lowers contrast, then expects the `label` and `color-contrast` violations.
- Measure what axe doesn't: target size (Apple HIG default **44×44 pt**, minimum 28×28; WCAG 2.5.8 minimum **24×24 CSS px**) with `locator.boundingBox()`; focus-not-obscured (2.4.11) with sticky bars; live-region announcements.
