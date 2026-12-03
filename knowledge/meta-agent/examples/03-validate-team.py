"""Worked example 3: validate the whole team against the roster and the conventions.

Checks: every skill parses and isn't disable-model-invocation; skill folders == roster skill IDs;
each agent's skills: == its owner/regular-use skills in the roster matrix; body starts with ## Personality
and has ## Before you answer pointing at knowledge/<name>/; only the orchestrator has Agent(...), listing
every specialist; every knowledge/<name>/ has docs/ (each note with a source link) and 2-4 examples (4 allowed since 2026-12-03 for a migration proof).

Run: python3 knowledge/meta-agent/examples/03-validate-team.py   (needs PyYAML: pip install pyyaml)
"""
import glob
import os
import re
import sys

import yaml

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
os.chdir(ROOT)
errors = []

skills = {}
for p in sorted(glob.glob(".claude/skills/*/SKILL.md")):
    text = open(p, encoding="utf8").read()
    fm = yaml.safe_load(text.split("---")[1])
    d = p.split("/")[2]
    if fm.get("name") != d:
        errors.append(f"{p}: name != folder")
    if len(fm.get("description", "")) > 1536:
        errors.append(f"{p}: description too long")
    if fm.get("disable-model-invocation") is True:
        errors.append(f"{p}: can't be preloaded")
    if text.count("\n") > 500:
        errors.append(f"{p}: over 500 lines")
    skills[d] = True

roster = open("docs/expert-roster.md", encoding="utf8").read()
id_to_skill = {}
for row in re.findall(r"^\|.*\|$", roster.split("### 2.0")[1].split("### 2.1")[0], re.M):
    for sid, name in re.findall(r"(S\d+) \| `([a-z0-9-]+)`", row):
        id_to_skill[sid] = name
if set(id_to_skill.values()) != set(skills):
    errors.append(f"roster vs skill folders differ: {set(id_to_skill.values()) ^ set(skills)}")

matrix = roster.split("### 2.1 Skill matrix")[1].split("### 2.2")[0]
header = next(l for l in matrix.splitlines() if l.startswith("| # |"))
cols = [c.strip() for c in header.strip("|").split("|")][2:]
short = dict(zip("ORC META ARCH API PWA SEC CON SABLE WREN QA NET FE DOM PAY AUTH".split(),
    "orchestrator meta-agent software-architect api-integration-open-meteo mobile-pwa-expert security-expert "
    "agent-console-engineer ui-designer-apple-liquid-glass ux-designer-apple-hig qa-engineer netlify-engineer "
    "frontend-engineer photography-domain-expert payments-stripe-expert supabase-auth-engineer".split()))
expected = {c: set() for c in cols}
for row in (l for l in matrix.splitlines() if l.startswith("| S")):
    cells = [c.strip() for c in row.strip("|").split("|")]
    for c, v in zip(cols, cells[2:]):
        if v in ("★", "●"):
            expected[c].add(id_to_skill[cells[0]])

orc_tools = ""
for c in cols:
    name = short[c]
    p = f".claude/agents/{name}.md"
    parts = open(p, encoding="utf8").read().split("---")
    fm, body = yaml.safe_load(parts[1]), "---".join(parts[2:]).strip()
    if set(fm.get("skills", [])) != expected[c]:
        errors.append(f"{name}: skills differ from roster ({set(fm['skills']) ^ expected[c]})")
    if not body.startswith("## Personality"):
        errors.append(f"{name}: body must start with ## Personality")
    if "## Before you answer" not in body or f"knowledge/{name}/" not in body:
        errors.append(f"{name}: missing ## Before you answer → knowledge/{name}/")
    has_agent = "Agent" in fm.get("tools", "")
    if has_agent != (name == "orchestrator"):
        errors.append(f"{name}: only the orchestrator may have the Agent tool")
    if name == "orchestrator":
        orc_tools = fm["tools"]
    kd = f"knowledge/{name}"
    docs = glob.glob(f"{kd}/docs/*.md")
    examples = [f for f in os.listdir(f"{kd}/examples")] if os.path.isdir(f"{kd}/examples") else []
    examples = [f for f in examples if f != "fixtures"]
    if len(docs) < 2:
        errors.append(f"{kd}/docs: needs at least 2 notes")
    for d in docs:
        if not re.search(r"https?://", open(d, encoding="utf8").read()):
            errors.append(f"{d}: no source link")
    if not 2 <= len(examples) <= 4:
        errors.append(f"{kd}/examples: needs 2-4 examples, has {len(examples)}")
for name in short.values():
    if name != "orchestrator" and name not in orc_tools:
        errors.append(f"orchestrator can't route to {name}")

print(f"{len(cols)} agents, {len(skills)} skills checked.")
print("\n".join(errors) if errors else "Team is consistent: roster, agents, skills and knowledge folders all agree.")
sys.exit(1 if errors else 0)
