# Claude Messages API: streaming

Source: https://platform.claude.com/docs/en/build-with-claude/streaming (read 2026-11-30)

- Set `"stream": true` (or use the SDK's `client.messages.stream(...)`) to receive **server-sent events**.
- **Get the final message without handling events:** the SDK helper (`finalMessage()` in TypeScript, `get_final_message()` in Python) uses streaming internally and returns the complete `Message`. This is "especially useful for requests with large `max_tokens` values, where the SDK requires streaming to avoid HTTP timeouts". Use it inside the background job.

## Event flow (every stream)

1. `message_start`: a `Message` with empty `content` (and initial `usage`)
2. per content block: `content_block_start` → any number of `content_block_delta` → `content_block_stop` (`index` = position in the final `content`)
3. one or more `message_delta`: top-level changes such as **`stop_reason`** and cumulative `usage.output_tokens`
4. `message_stop`

Plus any number of **`ping`** events. **`error`** events can arrive mid-stream, e.g. `{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}` (HTTP 529 equivalent). With the SDK, your code gets an exception instead. New event types may be added (versioning policy): **ignore unknown events gracefully**.

## Delta types

| Delta | Field | Use |
|---|---|---|
| `text_delta` | `text` | Forward to the console chat as it arrives |
| `input_json_delta` | `partial_json` | **Partial JSON strings** for `tool_use.input`. Accumulate them and parse once at `content_block_stop` (the final `input` is always an object) |
| `thinking_delta` | `thinking` | Thinking text. With `display: "omitted"`, only an empty string |
| `signature_delta` | `signature` | Sent just before a thinking block's `content_block_stop`. Pass thinking blocks back **unchanged** |

By default the API buffers each tool `input` key and value until it is complete, then sends it as chunked partial JSON (so there can be pauses while tools are being written).

## Error recovery (Claude 4.6 and later)

Capture the partial response. To continue, send a **user** message containing the partial response and an instruction like "Your previous response was interrupted and ended with [previous_response]. Continue from where you left off." Tool use and thinking blocks can't be partially recovered.

## In our Netlify Function

The chat endpoint streams text deltas to the browser as SSE and must finish within **60 s** (sync limit). See `examples/02-sse-accumulator.mjs` for the event handling, worked on the docs' own tool-use stream.
