// Runs every runnable worked example in knowledge/<agent>/examples and reports pass/fail.
//   *.mjs        → node
//   *.py         → python3 (03-validate-team.py needs PyYAML)
//   *.spec.mjs   → one Playwright run (playwright.config.mjs; Chromium; --trace off)
// Run: cd knowledge && npm install && npm run examples
import { execFileSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const results = [];
const run = (label, cmd, args) => {
  try {
    execFileSync(cmd, args, { cwd: here, stdio: ["ignore", "pipe", "pipe"], timeout: 300_000 });
    results.push([label, "PASS"]);
  } catch (e) {
    results.push([label, "FAIL"]);
    process.stderr.write(`\n--- ${label} ---\n${e.stdout ?? ""}${e.stderr ?? ""}\n`);
  }
};

for (const agent of readdirSync(here, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "node_modules").map((d) => d.name).sort()) {
  const ex = join(here, agent, "examples");
  if (!existsSync(ex)) continue;
  for (const f of readdirSync(ex).sort()) {
    const rel = `${agent}/examples/${f}`;
    if (f.endsWith(".spec.mjs")) continue;
    if (f.endsWith(".mjs")) run(rel, process.execPath, [rel]);
    else if (f.endsWith(".py")) run(rel, "python3", [rel]);
  }
}
run("playwright: */examples/*.spec.mjs (iPhone 13 + Pixel 7 profiles)", "npx", ["playwright", "test", "--trace", "off", "--reporter", "line"]);

for (const [label, status] of results) console.log(`${status === "PASS" ? "✓" : "✗"} ${status}  ${label}`);
const failed = results.filter(([, s]) => s === "FAIL").length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
