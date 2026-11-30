# Playwright: mocking the network (Netlify Forms, Stripe, Open-Meteo, Claude, GitHub)

Source: https://playwright.dev/docs/mock (read 2026-11-30)

```js
// Mock before navigating
await page.route('*/**/api/v1/fruits', async route => {
  const json = [{ name: 'Strawberry', id: 21 }];
  await route.fulfill({ json });
});

// Patch a real response
await page.route('*/**/api/v1/fruits', async route => {
  const response = await route.fetch();
  const json = await response.json();
  json.push({ name: 'Loquat', id: 100 });
  await route.fulfill({ response, json });
});

// Replay from a HAR file
await page.routeFromHAR('./hars/fruit.har', { url: '*/**/api/v1/fruits', update: false });
```

## Patterns we use (`examples/01-booking-deposit.spec.mjs`)

- **Serve the page under test** with `route.fulfill({ contentType: 'text/html', body })`, so tests need no server.
- **Netlify Forms:** route `POST /`. Read `route.request().postData()` and assert `form-name`, an empty `bot-field`, and `deposit_cents`.
- **Stripe:** route `https://buy.stripe.com/**` and **fulfill or abort**: tests must never reach real Stripe. Assert `client_reference_id` and the **encoded** `prefilled_email`.
- **Open-Meteo:** fulfill with the **real captured fixture** `knowledge/api-integration-open-meteo/examples/fixtures/open-meteo-miami-beach-2026-11-30.json`.
- **Failure paths:** `route.fulfill({ status: 500 })` → assert no redirect to Stripe and a "Nothing was charged" message.
- `context.route(...)` applies to every page in the context, including popups and service-worker requests.
