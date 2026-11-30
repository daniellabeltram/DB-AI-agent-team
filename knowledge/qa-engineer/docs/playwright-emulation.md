# Playwright: device emulation, locale, offline

Source: https://playwright.dev/docs/emulation (read 2026-11-30)

```js
// playwright.config: one project per device
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'Mobile Safari', use: { ...devices['iPhone 13'] } },
  ],
});
// or per context with the library: const context = await browser.newContext({ ...devices['iPhone 13'] });
```

| Option | Example | Our use |
|---|---|---|
| `locale`, `timezoneId` | `locale: 'en-GB', timezoneId: 'Europe/Paris'` | `en-US`, **`America/New_York`** (golden-hour times) |
| `permissions`, `geolocation` | `permissions: ['geolocation'], geolocation: { latitude, longitude }` | "Use my location" for custom spots |
| `colorScheme` | `'dark'` | Dark mode screenshots |
| `offline` | `use: { offline: true }`, or `context.setOffline(true)` at runtime | Offline drafts and the disabled Pay button |
| `reducedMotion`, `forcedColors`, `contrast` | `'reduce'`, `'active'`, `'more'` | Sable's reduced-motion and high-contrast checks |
| `javaScriptEnabled` | `false` | Check the blueprint form still exists without JS |

## Our setup (knowledge/playwright.config.mjs)

`devices['iPhone 13']` normally runs in **WebKit**. Our cloud sessions have **only Chromium installed**, so we set `browserName: 'chromium'`: we get the iPhone viewport, user agent and touch, but **not Safari's engine**. Real WebKit runs need `npx playwright install webkit` on a machine that allows it, plus a real-device VoiceOver pass. Always run with `--trace off` unless debugging.
