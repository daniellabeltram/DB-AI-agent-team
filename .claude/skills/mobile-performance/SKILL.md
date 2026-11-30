---
name: mobile-performance
description: Performance budgets for PhotobookingTeam on real phones - JavaScript and CSS size limits, images, fonts, first load on 4G, cost of backdrop-filter blur on mid-range Android, lazy-loading the Agent Console, and Lighthouse checks. Use when adding dependencies, images, fonts or effects, or reviewing load speed.
user-invocable: false
---

# Performance budgets on phones (S22)

Owner: `frontend-engineer`. Shared by `mobile-pwa-expert`, `ui-designer-apple-liquid-glass` and `qa-engineer`.

## Budgets (public pages; checked in CI)

| Metric | Budget |
|---|---|
| Initial JS (gzip) | ≤ 70 KB |
| Initial CSS (gzip) | ≤ 20 KB |
| Hero image | ≤ 150 KB (AVIF/WebP, `srcset`, explicit width and height) |
| Web fonts | 0 (system font stack) |
| Largest Contentful Paint (simulated 4G, mid-range phone) | ≤ 2.5 s |
| Cumulative Layout Shift | ≤ 0.1 |
| Interaction to Next Paint | ≤ 200 ms |

## Rules

- **Lazy-load `/console`** and the Markdown sanitizer; public visitors never download console code.
- SunCalc is tiny and fine; check the size of every other new dependency before adding it (`npm` package size, tree-shaking).
- Images: responsive `srcset`, `loading="lazy"` below the fold, `decoding="async"`, and reserved space.
- **Glass blur:** use `backdrop-filter` on few, fixed-size elements; don't animate blurred layers; fall back to solid when `prefers-reduced-transparency` is set or on low-end devices.
- Forecast loading: show a skeleton at the final size; the request is cached for 15 min server-side and up to 3 h in the SW.
- Precache only the app shell (not portfolio images) to keep SW install fast.

## Measuring

Lighthouse (performance plus accessibility; the PWA category no longer exists) via `@netlify/plugin-lighthouse` or locally, plus Playwright tests with CPU and network throttling. Report numbers before and after for any change that adds weight.
