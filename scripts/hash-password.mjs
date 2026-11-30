#!/usr/bin/env node
// Makes the value for the CONSOLE_PASSWORD_HASH env var (S-2). Run it on your own computer:
//
//   node scripts/hash-password.mjs            (asks for the password twice; nothing is echoed)
//   printf '%s' "$PW" | node scripts/hash-password.mjs   (reads it from stdin, for scripts)
//
// Never pass the password as a command-line argument (it would land in your shell history).
//
// Output: one line, the only thing printed to stdout:
//
//   scrypt$131072$8$1$<salt>$<hash>
//
//   scrypt    algorithm (Node crypto.scrypt)
//   131072    N = 2^17 (cost)      8  r (block size)      1  p (parallelism)
//   <salt>    16 random bytes, base64url (no padding)
//   <hash>    32-byte derived key, base64url (no padding)
//
// The password is NFKC-normalized first, exactly like netlify/functions/_lib/auth.ts verifyPassword().
// Paste the line into Netlify → Site configuration → Environment variables as CONSOLE_PASSWORD_HASH,
// scope Functions, "Contains secret values" on, then redeploy. The hash isn't the password, but keep it
// out of the repo, chats and tickets anyway.
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const N = 2 ** 17, r = 8, p = 1, KEYLEN = 32, SALTLEN = 16;
const MAXMEM = 256 * 1024 * 1024; // N=2^17, r=8 needs ~128 MiB; Node's default (32 MiB) would throw
const MIN_LENGTH = 12, MAX_LENGTH = 1024;

export function hashPassword(password) {
  const salt = randomBytes(SALTLEN);
  const hash = scryptSync(password.normalize("NFKC"), salt, KEYLEN, { N, r, p, maxmem: MAXMEM });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stderr.write(s); }; // mute typed characters
    rl.question(question, (answer) => { rl.close(); process.stderr.write("\n"); resolve(answer); });
  });
}

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data.replace(/\r?\n$/, "");
}

async function main() {
  let password;
  if (process.stdin.isTTY) {
    password = await askHidden("Console password: ");
    const again = await askHidden("Same password again: ");
    if (password !== again) {
      process.stderr.write("The two passwords don't match. Nothing was printed.\n");
      process.exit(1);
    }
  } else {
    password = await readStdin();
  }
  if (password.length < MIN_LENGTH || password.length > MAX_LENGTH) {
    process.stderr.write(`Use ${MIN_LENGTH}-${MAX_LENGTH} characters (a passphrase from your password manager is best).\n`);
    process.exit(1);
  }
  process.stdout.write(`${hashPassword(password)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
