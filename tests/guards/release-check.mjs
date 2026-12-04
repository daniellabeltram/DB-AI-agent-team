// Release check (owner: qa-engineer). NOT part of `npm run build`: it is expected to fail until the owner
// pastes the real Stripe Payment Link URLs (docs/stripe-setup-checklist.md). Run: node tests/guards/release-check.mjs
// It mirrors hasPlaceholderPaymentLinks() === false, and adds shape checks for each link.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { extractObjectConst } from "./lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const file = join(ROOT, "src/content/payment-links.ts");
if (!existsSync(file)) { console.log("FAIL  src/content/payment-links.ts missing"); process.exit(1); }

const links = extractObjectConst(readFileSync(file, "utf8"), "PAYMENT_LINKS");
const problems = [];
for (const id of ["headshots", "headshots-rush", "engagement", "family", "graduation", "adult-birthday", "baby-toddler", "kids-birthday", "real-estate"]) {
  const u = links?.[id];
  if (typeof u !== "string") { problems.push(`${id}: link missing`); continue; }
  if (u.includes("TODO")) problems.push(`${id}: still a TODO placeholder`);
  if (!/^https:\/\/buy\.stripe\.com\/[A-Za-z0-9_]{1,200}$/.test(u)) problems.push(`${id}: not a plain https://buy.stripe.com/<id> link`);
  if (/^https:\/\/buy\.stripe\.com\/test_/.test(u)) problems.push(`${id}: Stripe TEST-mode link (live links have no test_ prefix)`);
}
if (problems.length) {
  console.log("RELEASE CHECK FAIL");
  for (const p of problems) console.log(`  ${p}`);
  process.exit(1);
}
console.log("RELEASE CHECK PASS: eight live Payment Links present");
