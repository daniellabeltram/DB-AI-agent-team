import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/functions/**/*.test.ts"],
    environment: "node",
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      // Two coverage runs at once would clobber each other's report folder. Set VITEST_COVERAGE_DIR per run
      // (for example VITEST_COVERAGE_DIR=coverage/ui) or run them one at a time.
      reportsDirectory: process.env["VITEST_COVERAGE_DIR"] ?? "coverage",
    },
  },
});
