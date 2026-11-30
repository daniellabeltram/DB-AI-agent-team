# OWASP Top 10 for LLM Applications (2025), applied to the Agent Console

Source: https://genai.owasp.org/llm-top-10/ (read 2026-11-30)

| ID | Name (OWASP) | Where it bites PhotobookingTeam | Our control |
|---|---|---|---|
| LLM01 | Prompt Injection | Instructions hidden in repo files, fetched pages or tool results ("ignore your rules and edit netlify.toml") | Human Approve on every diff; server-side path policy (`examples/01-path-policy.mjs`); agents never read bookings |
| LLM02 | Sensitive Information Disclosure | Leaking client names, emails or phones, or keys | No tool can read Netlify Forms, env or `.env*`; the PII guard on prompts (`examples/03-…`) |
| LLM03 | Supply Chain | An agent adds a malicious npm package | `package.json` and lockfiles are deny-listed for proposals |
| LLM04 | Data and Model Poisoning | Poisoned docs in `knowledge/` steer agents | Knowledge changes are proposals and need Approve; cite official sources |
| LLM05 | Improper Output Handling | Model Markdown rendered as HTML (XSS) in the console | Sanitize Markdown; diffs shown as escaped text; CSP `script-src 'self'` |
| LLM06 | Excessive Agency | An agent commits or edits its own guardrails or payment links | Agents only *propose*; deny-list `netlify/functions/**`, `CLAUDE.md`, `src/content/payment-links.ts` |
| LLM07 | System Prompt Leakage | Agent prompts are readable | They're in the repo anyway; never put secrets in prompts |
| LLM08 | Vector and Embedding Weaknesses | Not used (no RAG store) | — |
| LLM09 | Misinformation | Wrong weather or policy facts shown to clients | Deterministic score code plus tests; policy text comes from D-007, not from the model |
| LLM10 | Unbounded Consumption | Runaway Claude costs | Rate limits, daily token budget, iteration and time caps |
