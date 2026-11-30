// Worked example 1: the Agent Console's agent list, built from the REAL .claude/agents/*.md files.
// Frontmatter → name, description, model alias → Claude API model ID, effort, color; body → personality + system prompt.
// Run: node knowledge/agent-console-engineer/examples/01-list-agents.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Alias → API model ID (Claude API reference, cached 2026-11). Full IDs must be on this allow-list too.
const MODEL_IDS = { opus: "claude-opus-5-5", inherit: "claude-opus-5-5", sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5", fable: "claude-fable-5-2" };
const ALLOWED_FULL_IDS = new Set(Object.values(MODEL_IDS));

// Minimal YAML frontmatter reader for our files: "key: value" scalars and "- item" lists.
// (In the function, use a real YAML parser such as gray-matter; this keeps the example dependency-free.)
export function parseAgent(text, file) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file}: missing frontmatter`);
  const fm = {}; let listKey = null;
  for (const line of m[1].split("\n")) {
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) { fm[listKey].push(item[1].trim()); continue; }
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    if (kv[2] === "") { listKey = kv[1]; fm[listKey] = []; } else { listKey = null; fm[kv[1]] = kv[2].trim(); }
  }
  const body = m[2].trim();
  const pers = /^## Personality\n([\s\S]*?)(?:\n## |\s*$)/.exec(body);
  if (!fm.name || !fm.description) throw new Error(`${file}: name and description are required`);
  if (!pers) throw new Error(`${file}: body must start with ## Personality`);
  const alias = fm.model ?? "inherit";
  const model = MODEL_IDS[alias] ?? (ALLOWED_FULL_IDS.has(alias) ? alias : null);
  if (!model) throw new Error(`${file}: model ${alias} is not allowed`);
  return { name: fm.name, description: fm.description, model, effort: fm.effort ?? "medium",
    color: fm.color ?? "blue", skills: fm.skills ?? [], personality: pers[1].trim(), systemPrompt: body };
}

const dir = new URL("../../../.claude/agents/", import.meta.url);
const agents = readdirSync(dir).filter((f) => f.endsWith(".md")).sort()
  .map((f) => parseAgent(readFileSync(new URL(f, dir), "utf8"), f));

for (const a of agents) console.log(`${a.name.padEnd(32)} ${a.model.padEnd(18)} ${a.color.padEnd(7)} ${a.personality.slice(0, 60)}…`);
assert.equal(agents.length, 14);
assert.ok(agents.every((a) => a.personality.length > 20));
assert.equal(agents.find((a) => a.name === "ui-designer-apple-liquid-glass").personality.startsWith("You are **Sable**"), true);
assert.equal(agents.find((a) => a.name === "payments-stripe-expert").model, "claude-opus-5-5");
assert.throws(() => parseAgent("---\nname: x\ndescription: y\nmodel: gpt-9\n---\n## Personality\nHi there, I am x.", "x.md"), /not allowed/);
console.log(`\n${agents.length} agents parsed; every card has a personality and an allowed model.`);
