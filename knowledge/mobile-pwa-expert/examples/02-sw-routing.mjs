// Worked example 2: the service worker's routing decision, as a pure function you can unit-test.
// sw.ts calls strategyFor(request) in its fetch handler (MDN: event.respondWith for handled routes;
// for "bypass" it simply doesn't call respondWith, so the browser handles the request normally).
// Run: node knowledge/mobile-pwa-expert/examples/02-sw-routing.mjs
import assert from "node:assert/strict";

const ORIGIN = "https://photobookingteam.example";
const SHELL = new Set(["/", "/index.html", "/book", "/planner", "/assets/app.js", "/assets/app.css", "/icons/icon-192.png"]);

export function strategyFor({ method, url }) {
  const u = new URL(url);
  if (u.origin !== ORIGIN) return "bypass";                        // buy.stripe.com, api.open-meteo.com, etc.
  if (method !== "GET") return "bypass";                           // POST / (Netlify Forms) is never cached
  if (u.pathname.startsWith("/console") || u.pathname.startsWith("/api/console")) return "bypass"; // private: never cache
  if (u.pathname === "/api/forecast") return "network-first";      // fresh weather, cache fallback ≤ 3 h
  if (u.pathname.startsWith("/booking/deposit-received")) return "network-first";
  if (SHELL.has(u.pathname) || u.pathname.startsWith("/assets/")) return "cache-first";
  return "network-first";
}

const cases = [
  [{ method: "GET", url: `${ORIGIN}/` }, "cache-first"],
  [{ method: "GET", url: `${ORIGIN}/assets/app.js` }, "cache-first"],
  [{ method: "GET", url: `${ORIGIN}/api/forecast?location=miami-beach&date=2026-12-21` }, "network-first"],
  [{ method: "POST", url: `${ORIGIN}/` }, "bypass"],
  [{ method: "GET", url: `${ORIGIN}/console` }, "bypass"],
  [{ method: "POST", url: `${ORIGIN}/api/console/chat` }, "bypass"],
  [{ method: "GET", url: "https://buy.stripe.com/test_eVa5nPg1j1wmfXq5kr?client_reference_id=PB-20261221-K7Q3" }, "bypass"],
];
for (const [req, want] of cases) {
  const got = strategyFor(req);
  console.log(`${req.method.padEnd(4)} ${req.url.replace(ORIGIN, "").slice(0, 70).padEnd(70)} → ${got}`);
  assert.equal(got, want);
}

// The matching fetch handler (pattern from MDN "Using Service Workers"):
const swSnippet = `
self.addEventListener("fetch", (event) => {
  const s = strategyFor({ method: event.request.method, url: event.request.url });
  if (s === "bypass") return;                          // no respondWith → normal network request
  event.respondWith(s === "cache-first" ? cacheFirst(event.request, event) : networkFirst(event.request, event));
});
self.addEventListener("activate", (event) => event.waitUntil(deleteOldCaches()));`;
assert.match(swSnippet, /if \(s === "bypass"\) return;/);
console.log("Routing verified: forms, payments and the console never touch the cache.");
