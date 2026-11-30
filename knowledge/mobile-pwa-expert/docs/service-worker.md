# Service worker: registration, lifecycle, caching

Sources (read 2026-11-30): https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers · https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation

## Registration and scope (MDN)

```js
const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
```

- Default scope = the directory the worker is in. `/js/sw.js` controls only `/js/…` unless the `Service-Worker-Allowed` header widens it. **Serve `sw.js` from the root.**
- Service workers need **HTTPS** (`localhost` counts as secure for development).

## Lifecycle

- **install**: `event.waitUntil(caches.open("v1").then(c => c.addAll([...])))` precaches the app shell.
- **activate**: delete old caches (`caches.keys()`, keep a list, `caches.delete(key)`).
- **fetch**: `event.respondWith(...)` for routes we handle.
- A new version **waits** while the old one controls open pages. `skipWaiting()` activates it right away; `clients.claim()` adopts open pages. **Ours:** show "Update available → Reload", then `skipWaiting`.

## Strategies (MDN)

- **Cache first:** return the cached response; otherwise fetch, then `cache.put(request, response.clone())` inside `event.waitUntil`.
- **Network first:** fetch; fall back to the cache when offline.
- Background Sync (`registration.sync.register(...)`, `sync` event) exists in Chromium. Chrome stops idle workers after about 30 s, and `waitUntil()` work over about 5 min is cut off. Push needs the `push` permission. **Silent push isn't supported by any browser.**

## Our routes

See `examples/02-sw-routing.mjs`: shell → cache-first; `/api/forecast` → network-first; **`POST /` (Netlify Forms), `buy.stripe.com` and `/console`, `/api/console/*` → bypass** (never cached). Paying the deposit needs a connection, so disable the Pay button offline.
