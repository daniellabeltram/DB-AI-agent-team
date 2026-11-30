// Playwright config for the worked examples in knowledge/*/examples/*.spec.mjs
// Device presets from https://playwright.dev/docs/emulation. Only Chromium is installed in our cloud
// sessions, so the iPhone preset runs in Chromium (viewport, user agent, touch). Real WebKit/Safari
// coverage needs `npx playwright install webkit` on a machine that allows it.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "**/examples/*.spec.mjs",
  reporter: [["list"]],
  use: { trace: "off", locale: "en-US", timezoneId: "America/New_York" },
  projects: [
    { name: "iPhone 13 (Chromium emulation)", use: { ...devices["iPhone 13"], browserName: "chromium" } },
    { name: "Pixel 7", use: { ...devices["Pixel 7"] } },
  ],
});
