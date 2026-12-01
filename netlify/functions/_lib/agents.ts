// Reads the team's agent files (.claude/agents/*.md, bundled through netlify.toml `included_files`).
// Pulled forward from Wave 2 because GET /api/console/agents needs it; Wave 2 chat and jobs reuse it
// (`systemPrompt`, `effort`). Agent files are repo content: parse strictly and treat them as data.
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { logEvent } from "./errors.ts";

/** Agent `model:` alias → Claude API model ID (orchestrator brief, Wave 1). Anything else is rejected. */
export const MODEL_IDS: Readonly<Record<string, string>> = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
};
const ALLOWED_MODEL_IDS: ReadonlySet<string> = new Set(Object.values(MODEL_IDS));

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export interface AgentDefinition {
  /** kebab-case id, e.g. "qa-engineer" */
  name: string;
  /** Persona from the Personality section ("You are **Tess**"), or null if it has none. */
  persona: string | null;
  /** Claude API model ID. */
  model: string;
  effort: Effort;
  /** The `## Personality` section text (shown on the card). */
  personality: string;
  /** Whole Markdown body: the system prompt (server-only; never sent by GET /agents). */
  systemPrompt: string;
  /** `skills:` from the frontmatter (directory names under .claude/skills). Server-only. */
  skills: string[];
}

/** What GET /api/console/agents returns per agent: name, persona, model and personality only. */
export type PublicAgent = Pick<AgentDefinition, "name" | "persona" | "model" | "personality">;

export function toPublicAgent(a: AgentDefinition): PublicAgent {
  return { name: a.name, persona: a.persona, model: a.model, personality: a.personality };
}

export class AgentFileError extends Error {
  override name = "AgentFileError";
}

const MAX_FILE_BYTES = 64 * 1024;
const NAME = /^[a-z][a-z0-9-]{1,63}$/;

/** Minimal frontmatter reader for our files: `key: value` scalars and indented `- item` lists. */
function parseFrontmatter(block: string, file: string): Map<string, string | string[]> {
  const fm = new Map<string, string | string[]>();
  let listKey: string | null = null;
  for (const line of block.split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item) {
      const list = listKey ? fm.get(listKey) : undefined;
      if (!Array.isArray(list)) throw new AgentFileError(`${file}: list item without a key`);
      list.push(item[1]!.trim());
      continue;
    }
    const kv = /^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (!kv) throw new AgentFileError(`${file}: unreadable frontmatter line`);
    const key = kv[1]!;
    if (fm.has(key)) throw new AgentFileError(`${file}: duplicate key ${key}`);
    const value = kv[2]!.trim();
    if (value === "") {
      listKey = key;
      fm.set(key, []);
    } else {
      listKey = null;
      fm.set(key, value.replace(/^(["'])(.*)\1$/, "$2"));
    }
  }
  return fm;
}

function scalar(fm: Map<string, string | string[]>, key: string): string | undefined {
  const v = fm.get(key);
  return typeof v === "string" ? v : undefined;
}

/** Parses one agent file. Throws AgentFileError on anything unexpected (fail closed). */
export function parseAgentFile(text: string, file: string): AgentDefinition {
  if (Buffer.byteLength(text, "utf8") > MAX_FILE_BYTES) throw new AgentFileError(`${file}: too large`);
  const src = text.replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
  if (!m) throw new AgentFileError(`${file}: missing frontmatter`);
  const fm = parseFrontmatter(m[1]!, file);
  const body = m[2]!.trim();

  const name = scalar(fm, "name");
  if (!name || !NAME.test(name)) throw new AgentFileError(`${file}: name missing or not kebab-case`);
  if (!scalar(fm, "description")) throw new AgentFileError(`${file}: description missing`);

  const alias = scalar(fm, "model");
  if (!alias) throw new AgentFileError(`${file}: model missing`);
  const model = MODEL_IDS[alias] ?? (ALLOWED_MODEL_IDS.has(alias) ? alias : undefined);
  if (!model) throw new AgentFileError(`${file}: model is not allowed`);

  const effortRaw = scalar(fm, "effort") ?? "medium";
  if (!(EFFORTS as readonly string[]).includes(effortRaw)) throw new AgentFileError(`${file}: effort is not allowed`);

  const pers = /^## Personality\n([\s\S]*?)(?=\n## |$)/.exec(body);
  const personality = pers?.[1]?.trim() ?? "";
  if (!personality) throw new AgentFileError(`${file}: body must start with ## Personality`);
  if (personality.length > 2000) throw new AgentFileError(`${file}: personality section too long`);

  const persona = /^You are \*\*([A-Z][A-Za-z' -]{0,39})\*\*/.exec(personality)?.[1] ?? null;
  const skillsRaw = fm.get("skills");
  const skills = Array.isArray(skillsRaw) ? skillsRaw.filter((s) => SKILL_NAME.test(s)).slice(0, MAX_SKILLS) : [];
  return { name, persona, model, effort: effortRaw as Effort, personality, systemPrompt: body, skills };
}

// ---------------------------------------------------------------- skills (preloaded into the system prompt)

const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** Claude Code preloads at most 32 skills per agent. */
const MAX_SKILLS = 32;
const MAX_SKILL_BYTES = 64 * 1024;
/** Upper bound for all of one agent's skills together (keeps the cached system prompt reasonable). */
export const MAX_SKILLS_TOTAL_BYTES = 160 * 1024;

export function skillsDirCandidates(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  return [resolve(process.cwd(), ".claude/skills"), resolve(here, "../../../.claude/skills")];
}

/** The body of one SKILL.md without its frontmatter, or null when it's missing, too large or misnamed. */
export async function loadSkill(name: string, dir?: string): Promise<string | null> {
  if (!SKILL_NAME.test(name)) return null;
  const root = dir ?? skillsDirCandidates().find((d) => existsSync(d));
  if (!root) return null;
  try {
    const text = (await readFile(join(root, name, "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");
    if (Buffer.byteLength(text, "utf8") > MAX_SKILL_BYTES) return null;
    return text.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  } catch {
    return null;
  }
}

const skillCache = new Map<string, Promise<string | null>>();

/**
 * The agent body plus its preloaded skills, as Claude Code does for subagents (`skills:` field).
 * Missing skills are skipped (Claude Code does the same) and logged by name.
 */
export async function buildAgentSystemText(agent: AgentDefinition, dir?: string): Promise<string> {
  const parts = [agent.systemPrompt];
  let total = Buffer.byteLength(agent.systemPrompt, "utf8");
  for (const name of agent.skills) {
    const key = `${dir ?? ""}|${name}`;
    let p = skillCache.get(key);
    if (!p) {
      p = loadSkill(name, dir);
      skillCache.set(key, p);
    }
    const body = await p;
    if (body === null) {
      logEvent("skill_missing", { agent: agent.name, skill: name });
      continue;
    }
    const block = `<skill name="${name}">\n${body}\n</skill>`;
    const size = Buffer.byteLength(block, "utf8");
    if (total + size > MAX_SKILLS_TOTAL_BYTES) {
      logEvent("skill_skipped_size", { agent: agent.name, skill: name });
      continue;
    }
    total += size;
    parts.push(block);
  }
  if (parts.length === 1) return agent.systemPrompt;
  return `${parts[0]}\n\n# Preloaded skills (team knowledge)\n\n${parts.slice(1).join("\n\n")}`;
}

/**
 * Where the bundled agent files are. Netlify runs functions with the bundle root as cwd and keeps
 * `included_files` at their repo-relative paths; the second candidate covers running from source.
 */
export function agentDirCandidates(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  return [resolve(process.cwd(), ".claude/agents"), resolve(here, "../../../.claude/agents")];
}

/** Loads every valid agent, sorted by name. Invalid files are skipped and logged by file name only. */
export async function loadAgents(dir?: string): Promise<AgentDefinition[]> {
  const target = dir ?? agentDirCandidates().find((d) => existsSync(d));
  if (!target) {
    logEvent("agents_dir_missing");
    return [];
  }
  const files = (await readdir(target)).filter((f) => /^[a-z0-9-]+\.md$/.test(f)).sort();
  const out: AgentDefinition[] = [];
  const seen = new Set<string>();
  for (const f of files) {
    try {
      const agent = parseAgentFile(await readFile(join(target, f), "utf8"), f);
      if (seen.has(agent.name)) throw new AgentFileError(`${f}: duplicate agent name`);
      seen.add(agent.name);
      out.push(agent);
    } catch (err) {
      logEvent("agent_file_skipped", { file: f, reason: err instanceof AgentFileError ? err.message : "read error" });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

let cache: Promise<AgentDefinition[]> | undefined;

/** Cached per warm instance: agent files only change by commit, and every commit redeploys. */
export function getAgents(): Promise<AgentDefinition[]> {
  cache ??= loadAgents().catch((err: unknown) => {
    cache = undefined;
    throw err;
  });
  return cache;
}

export async function findAgent(name: string): Promise<AgentDefinition | undefined> {
  if (!NAME.test(name)) return undefined;
  return (await getAgents()).find((a) => a.name === name);
}
