# Playwright: service workers (PWA tests)

Source: https://playwright.dev/docs/service-workers (read 2026-11-30)

- **Block service workers** when a test needs plain network routing: `use: { serviceWorkers: 'block' }`.
- Requests made **by** a service worker are reported on the **BrowserContext**: `browserContext.on('request' | 'requestfinished' | 'response' | 'requestfailed')` fire, `browserContext.route()` sees them, `request.serviceWorker()` is set, and `request.frame()` **throws**.
- For page requests, `response.fromServiceWorker()` returns `true` when the SW's fetch handler answered them. Use it to prove the app shell came from cache.
- List workers with `browserContext.serviceWorkers()`, or wait for one:

```js
const serviceWorkerPromise = context.waitForEvent('serviceworker');
await page.goto('/example-with-a-service-worker.html');
const serviceworker = await serviceWorkerPromise;
```

- **Service workers are only supported on Chromium-based browsers** in Playwright, which matches our Chromium-only cloud setup.

## Our PWA test plan

1. Load once online → wait for `serviceworker` → reload with `context.setOffline(true)` → the shell renders, and `response.fromServiceWorker()` is true for `/`.
2. After using `/console`, assert no `/console` or `/api/console` entries in Cache Storage (`page.evaluate(() => caches.keys())` plus entry checks).
3. `POST /` (Netlify Forms) and `buy.stripe.com` are **never** served from the SW.
