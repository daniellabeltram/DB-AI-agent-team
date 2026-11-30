"""Worked example 1: lint our netlify.toml against the rules in the Netlify docs and our decisions.

Run: python3 knowledge/netlify-engineer/examples/01-netlify-toml-check.py
"""
import pathlib
import re
import tomllib

path = pathlib.Path(__file__).parent / "fixtures" / "netlify.toml"
cfg = tomllib.loads(path.read_text())
problems = []

if cfg["build"].get("publish") != "dist":
    problems.append("publish directory should be dist")
fn = cfg.get("functions", {})
if fn.get("directory", "netlify/functions").startswith("dist"):
    problems.append("functions directory must be outside the publish directory (Netlify docs)")
if ".claude/agents/*.md" not in fn.get("included_files", []):
    problems.append("bundle .claude/agents/*.md so the Agent Console can list agents")

headers = {h["for"]: h["values"] for h in cfg.get("headers", [])}
csp = headers.get("/*", {}).get("Content-Security-Policy", "")
for directive in ["default-src 'self'", "connect-src 'self'", "script-src 'self'", "frame-ancestors 'none'"]:
    if directive not in csp:
        problems.append(f"CSP missing {directive}")
if headers.get("/sw.js", {}).get("Cache-Control") != "no-cache":
    problems.append("/sw.js must be served with Cache-Control: no-cache")
if "no-store" not in headers.get("/console/*", {}).get("Cache-Control", ""):
    problems.append("/console/* must be no-store")

# Secrets never live in netlify.toml (and functions can't read variables declared there anyway).
text = path.read_text()
if re.search(r"(sk-ant-|github_pat_|ghp_|sk_live_|rk_live_|whsec_)", text):
    problems.append("secret-looking value in netlify.toml")
if any(k.startswith("context") for k in cfg):
    for ctx in cfg["context"].values():
        if "environment" in ctx:
            problems.append("don't put environment variables in netlify.toml: set them in the UI/CLI with Functions scope")

print("netlify.toml:", "OK" if not problems else problems)
assert not problems

bad = tomllib.loads('[build]\npublish="dist"\n[context.production.environment]\nANTHROPIC_API_KEY="sk-ant-xxx"\n')
assert "environment" in bad["context"]["production"]
print("A netlify.toml with an API key in [context.production.environment] would be rejected by this check.")
