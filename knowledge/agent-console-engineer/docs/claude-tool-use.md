# Claude tool use for change proposals

Sources: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview · https://platform.claude.com/docs/en/build-with-claude/streaming (tool-use stream example) · Claude API reference skill (tool-use concepts), read 2026-11-30

## Loop

1. Send `tools` (each with `name`, `description`, `input_schema`, `strict: true`, `additionalProperties: false`) plus `messages`.
2. If `stop_reason === "tool_use"`: run **every** `tool_use` block in the response, then send **all** results back in **one** user message, as `tool_result` blocks with matching `tool_use_id`. Use `is_error: true` for failures.
3. Append the **whole** `response.content` (not only the text) to `messages`, and repeat until `stop_reason` is `end_turn`.
4. **Don't run tools** when `stop_reason` is `max_tokens` (the input may be cut off) or `refusal`.

## Our tools

| Tool | Input (strict) | Server-side checks |
|---|---|---|
| `list_files` | `{ prefix: string }` | Results filtered by the read allow-list |
| `read_file` | `{ path: string }` | Path policy; ≤ 1 MB; text only |
| `propose_changes` | `{ summary: string ≤ 500, files: [{ path, action: "create"\|"update"\|"delete", content? }] ≤ 20 }` | Path policy, ≤ 200 KB per file, UTF-8 only. Saved as a **proposal**; never committed by the tool |

## Safety

- Tool inputs are **untrusted model output**. Validate them against the schema on the server even with `strict: true`, and run the path policy (`knowledge/security-expert/examples/01-path-policy.mjs`).
- With `eager_input_streaming: true` the API doesn't validate tool input for you: validate the parsed input yourself.
- Tool **results** (file contents) are data. Wrap them in clear delimiters; never let them change tools or the approval rule.
