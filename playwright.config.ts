import { defineConfig, devices } from "@playwright/test";

// E2E runs against `vite preview` of dist/ (run `npm run build` first). Netlify Functions are
// NOT served, so tests mock /api/*, POST / and buy.stripe.com with page.route().
// Only Chromium is installed (PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers).
const { defaultBrowserType: _a, ...iPhone13 } = devices["iPhone 13"];
const { defaultBrowserType: _b, ...pixel7 } = devices["Pixel 7"];
const PORT = 4173;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "en-US",
    timezoneId: "America/New_York",
    trace: "off",
  },
  projects: [
    { name: "iPhone 13", use: { ...iPhone13, browserName: "chromium" } },
    { name: "Pixel 7", use: { ...pixel7, browserName: "chromium" } },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env["CI"],
    timeout: 60_000,
  },
});
