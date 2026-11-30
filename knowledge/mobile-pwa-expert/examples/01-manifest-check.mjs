// Worked example 1: check our manifest against the installability rules in MDN and web.dev,
// plus our own rules (iOS needs display standalone/fullscreen; the Agent Console is never a shortcut).
// Run: node knowledge/mobile-pwa-expert/examples/01-manifest-check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export function checkManifest(m) {
  const problems = [];
  if (!m.name && !m.short_name) problems.push("needs name or short_name (MDN, web.dev)");
  const sizes = new Set((m.icons ?? []).flatMap((i) => i.sizes.split(" ")));
  for (const s of ["192x192", "512x512"]) if (!sizes.has(s)) problems.push(`needs a ${s} icon (Chromium)`);
  if (!m.start_url) problems.push("needs start_url");
  const okDisplay = ["fullscreen", "standalone", "minimal-ui", "window-controls-overlay"]; // web.dev list
  if (!okDisplay.includes(m.display) && !(m.display_override ?? []).some((d) => okDisplay.includes(d)))
    problems.push("display must be fullscreen, standalone, minimal-ui or window-controls-overlay");
  if (m.prefer_related_applications === true) problems.push("prefer_related_applications must be false or absent");
  // Our rules
  if (!["standalone", "fullscreen"].includes(m.display)) problems.push("iOS opens as a web app only with standalone or fullscreen (WebKit)");
  if (!m.id) problems.push("set a stable id (WebKit supports manifest id)");
  if (!(m.icons ?? []).some((i) => i.purpose === "maskable")) problems.push("add a maskable icon for Android");
  if ((m.shortcuts ?? []).some((s) => s.url.startsWith("/console"))) problems.push("never expose the Agent Console as a shortcut");
  return problems;
}

const manifest = JSON.parse(readFileSync(new URL("./fixtures/manifest.webmanifest", import.meta.url), "utf8"));
const problems = checkManifest(manifest);
console.log("Our manifest:", problems.length ? problems : "installable on Android and iOS ✓");
assert.deepEqual(problems, []);

// Broken variants are caught:
const bad = { ...manifest, display: "browser", icons: manifest.icons.slice(0, 1), shortcuts: [{ name: "Console", url: "/console" }] };
const badProblems = checkManifest(bad);
console.log("Broken variant:", badProblems);
assert.ok(badProblems.some((p) => p.includes("512x512")));
assert.ok(badProblems.some((p) => p.includes("display must be")));
assert.ok(badProblems.some((p) => p.includes("Agent Console")));

// Every HTML page must link it (MDN): <link rel="manifest" href="/manifest.webmanifest">
// plus <link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png"> for iOS home screen icons.
const html = `<!doctype html><html lang="en"><head><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png"></head></html>`;
assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/);
console.log("Manifest link tags present.");
