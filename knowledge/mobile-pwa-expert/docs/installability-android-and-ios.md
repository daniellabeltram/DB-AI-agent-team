# Installability on Android and iPhone

Sources (read 2026-11-30): https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable · https://web.dev/articles/install-criteria · https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/

## Required manifest members (MDN)

- `name` or `short_name`
- `icons` containing a **192px and a 512px** icon (required by Chromium browsers: Chrome, Samsung Internet, Edge)
- `start_url`
- `display` and/or `display_override`
- `prefer_related_applications` **false or absent**

Serve over **HTTPS** (or `localhost` for development). Link the manifest from **every page**: `<link rel="manifest" href="manifest.json">`. A service worker is **not required** for installability (MDN), but we use one for offline.

## Chrome's extra criteria (web.dev)

- Not already installed.
- **User engagement:** clicked or tapped the page at least once, **and** spent at least **30 seconds** viewing it (at any time).
- `display` must be `fullscreen`, `standalone`, `minimal-ui` or `window-controls-overlay`.

## iPhone and iPad (MDN + WebKit)

- **iOS 16.3 and earlier:** install only from Safari. **iOS 16.4 and later:** from the Share menu in Safari, Chrome, Edge, Firefox and Orion.
- **No `beforeinstallprompt` on iOS** (MDN), so show our own "Tap Share, then Add to Home Screen" instructions.
- The manifest `display` must be **`standalone` or `fullscreen`** to open as a web app (WebKit).
- Manifest **`id`** is supported. Home Screen web apps get **Web Push** (iOS 16.4+, permission only from a user gesture like a tap) and the **Badging API** (`setAppBadge`, `clearAppBadge`).
- Without an icon, WebKit generates a monogram fallback icon. We provide an `apple-touch-icon` (180×180).

Verified by `examples/01-manifest-check.mjs` against our `fixtures/manifest.webmanifest`.
