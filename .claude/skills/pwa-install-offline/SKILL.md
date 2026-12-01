---
name: pwa-install-offline
description: Making PhotobookingTeam an installable, offline-capable PWA on iPhone and Android - manifest fields and icons, Chrome install criteria, beforeinstallprompt vs iOS Add to Home Screen, service worker caching per route, offline booking drafts, update flow and iOS push limits. Use for anything touching the manifest, sw.ts, install UI or offline behavior.
user-invocable: false
---

# PWA install, manifest and service worker (S11)

Owner: `mobile-pwa-expert`. Shared by `security-expert`, `ux-designer-apple-hig`, `qa-engineer`, `netlify-engineer` and `frontend-engineer`.

Sources: MDN Making PWAs installable and Offline and background operation · https://web.dev/articles/install-criteria · https://webkit.org/blog/13878/ · `docs/02-pwa-installability.md`.

## Manifest (`/manifest.webmanifest`, `application/manifest+json`)

Required: `name`/`short_name`, `icons` with **192px and 512px** (plus a 512 maskable), `start_url`, `display: "standalone"` (iOS needs `standalone` or `fullscreen`), and no `prefer_related_applications: true`. Also set `id: "/"`, `scope`, `theme_color`, `background_color`, `screenshots` (narrow) and `shortcuts` (Book, Planner; **never** Console). Every page links it, and every page has `<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">`. HTTPS comes from Netlify.

## Install UX

- **Android/Chromium:** installable after engagement (a tap plus 30 s on the page). Catch `beforeinstallprompt`, call `preventDefault()`, keep the event, show our own "Install app" button, then call `event.prompt()` on tap.
- **iOS:** no `beforeinstallprompt`. When on iOS and not standalone (`matchMedia('(display-mode: standalone)')` or `navigator.standalone`), show dismissible instructions: Share → *Add to Home Screen*. Since iOS 16.4 this works from Safari, Chrome, Edge, Firefox and Orion.
- Don't show install prompts on the first visit or during the booking form. Show them on the "Deposit received" page (`/booking/deposit-received`, D-007), the post-payment confirmation.

## Service worker (`src/sw.ts`; human-reviewed only, deny-listed for console proposals)

| Route | Strategy |
|---|---|
| App shell (HTML, JS, CSS, icons, fonts) | Precache on install, cache-first, versioned cache name |
| `GET /api/forecast` | Network-first, cache fallback ≤ 3 h, show "updated X ago" |
| `POST /` (Netlify Forms) | **Never cached.** Offline → save the draft in IndexedDB and show "Saved, not sent yet". **Paying the deposit needs a connection**: disable the Pay button offline and show a separate **"Save my request and send it later"** button (with the only submit button disabled, browsers block Enter-to-submit, so the draft needs its own action; found by `knowledge/qa-engineer/examples/03-offline-draft.spec.mjs`) |
| `buy.stripe.com` (Stripe Payment Link) | Cross-origin navigation; the SW never touches it |
| `/console*`, `/api/console/*` | **Bypass the SW entirely** (no `respondWith`) |

- Retry queued bookings: Chromium Background Sync (`registration.sync.register('send-booking')`). On iOS, ask on next open: "Send your saved request now?"
- Updates: serve `sw.js` with `Cache-Control: no-cache`, detect the waiting worker, show "Update available → Reload", then `skipWaiting`.
- Never keep the only copy of important data on the device (WebKit may evict storage).

## Push (phase 2, not in v1)

iOS web push works only for **Home Screen** apps on iOS 16.4+, with permission asked from a user tap. Email (Netlify Forms notification) stays the primary channel.

## Native wrapper

Not in v1 (D-001). Consider Capacitor only for an App Store presence or native features, and note Apple guideline 4.2 rejects thin website wrappers. See `docs/02-pwa-installability.md` §6.

## Checks

The manifest validates; the SW registers; an offline reload shows the shell; no console response is in Cache Storage; the install button appears on Android after engagement; iOS instructions appear only in the browser, not when standalone.
