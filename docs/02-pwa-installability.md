# 02 · PWA installability on iPhone and Android, and when to use Capacitor

Sources: [MDN: Making PWAs installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [MDN: Offline and background operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation), [MDN: Web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest), [web.dev: install criteria](https://web.dev/articles/install-criteria), [WebKit: Web Push for Web Apps on iOS and iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [Capacitor docs](https://capacitorjs.com/docs/), [Apple App Review Guidelines §4.2](https://developer.apple.com/app-store/review/guidelines/).

---

## 1. Installability checklist (all browsers)

From MDN, the manifest must have:

- [ ] `name` or `short_name`
- [ ] `icons` with a **192px and a 512px** icon (Chromium requires both)
- [ ] `start_url`
- [ ] `display` and/or `display_override`
- [ ] `prefer_related_applications` set to `false` or left out

The site must:

- [ ] be served over **HTTPS**. Netlify does this by default; `localhost` also counts for development
- [ ] link the manifest from **every page**: `<link rel="manifest" href="/manifest.webmanifest">` (MIME type `application/manifest+json`)

Service worker: MDN says it is **not required** for installability, but we want one for offline use.

## 2. Android (Chrome, Samsung Internet, Edge)

From web.dev, Chrome's install criteria are:

- the app is not already installed
- **user engagement:** the user has clicked or tapped the page at least once and spent at least **30 seconds** on it
- HTTPS
- a manifest with `short_name` or `name`, 192px and 512px icons, `start_url`, `display` set to one of `fullscreen` / `standalone` / `minimal-ui` / `window-controls-overlay`, and no `prefer_related_applications: true`

When the page is installable, the browser fires **`beforeinstallprompt`** on `window`. The app can:

1. listen for it and call `event.preventDefault()`
2. keep the event and show its own "Install app" button
3. call `event.prompt()` when the user taps that button

## 3. iPhone and iPad (Safari and WebKit)

- **No `beforeinstallprompt` on iOS** (MDN). The app must show its own **instructions**: "Tap Share, then Add to Home Screen". Show them only on iOS, and only when the app is not already running standalone. Check with `matchMedia('(display-mode: standalone)')` or `navigator.standalone`.
- **iOS 16.4 and later:** you can add to Home Screen from the Share menu in Safari, Chrome, Edge, Firefox and Orion. On iOS 16.3 and earlier, only Safari can do it (MDN, WebKit).
- **Manifest `display` must be `standalone` or `fullscreen`** for the app to open as a web app (WebKit).
- **Web Push on iOS works only for Home Screen web apps** (iOS/iPadOS 16.4+). The permission request must come from a direct user gesture, such as tapping a "Notify me" button (WebKit).
- **Badging API** (`navigator.setAppBadge`, `clearAppBadge`) works in Home Screen web apps on iOS 16.4+.
- The manifest **`id`** member is supported. Set it to a stable value, e.g. `"/"`.
- Still add `<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">` (180×180, no transparency) so the Home Screen icon looks right on every iOS version.
- **EU note:** in early 2024 Apple announced removing Home Screen web apps in the EU and then reversed it. Home Screen web apps stay WebKit-powered. Worth re-checking if EU clients matter (they mostly won't for South Florida).
- **Storage:** WebKit can evict script-written storage (IndexedDB, Cache) for sites not used recently. Home Screen apps are treated differently from Safari tabs. **Never keep the only copy of anything important on the device.** Bookings must reach the server.

## 4. Recommended manifest

```json
{
  "id": "/",
  "name": "PhotobookingTeam · Daniella Beltram Photography",
  "short_name": "DB Photo",
  "description": "Book a portrait, couples, family or event session and see the golden-hour forecast.",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "background_color": "#faf7f2",
  "theme_color": "#1f2a37",
  "orientation": "portrait",
  "categories": ["photography", "lifestyle"],
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "screenshots": [
    { "src": "/screenshots/booking-narrow.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow" }
  ],
  "shortcuts": [
    { "name": "Book a session", "url": "/book" },
    { "name": "Golden-hour planner", "url": "/planner" }
  ]
}
```

The **Agent Console** (`/console`) should **not** be in `shortcuts`. Also consider excluding it from the service worker entirely (see below).

## 5. Service worker strategy

MDN describes **cache first**, **network first** and stale-while-revalidate patterns using the `Cache` API (`caches.open`, `cache.put`, `caches.match`).

| Request | Strategy | Why |
|---|---|---|
| App shell (HTML, CSS, JS, icons, fonts) | Precache on `install`, cache first, versioned cache name | Instant start, works offline |
| `GET /api/forecast?...` | Network first, fall back to cache, **max age 3 hours**, and show "last updated 2 h ago" | Forecasts go stale |
| `POST /api/bookings` | **Never cache.** If offline, save the draft to IndexedDB and tell the user it is *not sent yet* | Avoids a false "booked" message |
| `/console/*`, `/api/console/*`, `/api/admin/*` | **Bypass the service worker** (network only, `Cache-Control: no-store`) | Private data must never sit in a shared cache |

Offline booking retry:

- **Chromium:** Background Sync (`registration.sync.register('send-booking')`) sends the queued booking when the connection returns. Chrome stops idle service workers after about 30 s, and `waitUntil()` work over about 5 minutes is cut off (MDN).
- **Safari/iOS:** no Background Sync. On next app open, check IndexedDB and ask "Send your saved booking request now?"

Update flow: use a version constant in `sw.js`, call `self.skipWaiting()` only after the user taps "Update available, reload", and serve `sw.js` with `Cache-Control: no-cache` from `netlify.toml`.

Push notifications ("Your session is confirmed", "Forecast changed for your date") are **phase 2**. On iOS they work only if the client installed the app, so email stays the primary channel.

## 6. When to use a native wrapper (Capacitor) instead

[Capacitor](https://capacitorjs.com/docs/) is an open-source native runtime. It packages the same web app into a WebView inside real Xcode and Android Studio projects, and adds a native bridge to plugins (camera, share, push, and others).

**Stay a PWA (recommended for v1) because:**

- Booking, forecast and intake are forms plus `fetch`, which the web does well
- No app-store review, fees or update delays; a Netlify deploy updates everyone at once
- Agent Console changes deploy instantly, which fits the "approve, commit, redeploy" loop
- Clients usually book once or twice a year, and few want to install an app for that

**Consider Capacitor later only if one of these becomes true:**

| Need | Why a PWA falls short |
|---|---|
| Listing in the App Store or Play Store for discoverability or trust | PWAs aren't listed in the App Store |
| Reliable push for clients who never "Add to Home Screen" | iOS web push requires the Home Screen install |
| Native features: background location, HealthKit, contacts, rich native share sheets, NFC on iOS | Not available or limited on iOS web |
| Offline galleries or client proofing with large photo sets | WebKit storage eviction and quota limits |
| In-app purchases | Store-billing rules |

**Risk:** Apple guideline **4.2 Minimum Functionality** says an app should "elevate it beyond a repackaged website", and **4.2.2** says apps shouldn't primarily be "marketing materials… web clippings… or a collection of links." A thin Capacitor wrapper around the booking site risks rejection. If we go native, add real native value first (push reminders, a client gallery, a calendar add, a shoot-day checklist).

Android also offers **Trusted Web Activity** (Bubblewrap) to put a PWA in the Play Store with little extra code. That's a cheaper Android-only step before full Capacitor.
