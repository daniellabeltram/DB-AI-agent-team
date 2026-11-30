// Worked example 2: reading a Claude Messages API stream (server-sent events) correctly.
// The input below is the official "Streaming request with tool use" response from
// https://platform.claude.com/docs/en/build-with-claude/streaming (shortened text deltas, same structure).
// In the Netlify Function, the TypeScript SDK's client.messages.stream(...) does this for you; this
// example shows what the events mean so the console can forward text and catch tool input safely.
// Run: node knowledge/agent-console-engineer/examples/02-sse-accumulator.mjs
import assert from "node:assert/strict";

const RAW = `event: message_start
data: {"type":"message_start","message":{"id":"msg_014p7gG3wDgGV9EUtLvnow3U","type":"message","role":"assistant","model":"claude-opus-5","stop_sequence":null,"usage":{"input_tokens":472,"output_tokens":2},"content":[],"stop_reason":null}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}

event: ping
data: {"type": "ping"}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Okay, let's check the weather for San Francisco, CA:"}}

event: content_block_stop
data: {"type":"content_block_stop","index":0}

event: content_block_start
data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_01T1x1fJ34qAmk2tNTrN7Up6","name":"get_weather","input":{}}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"location\\":"}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":" \\"San"}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":" Francisc"}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"o,"}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":" CA\\"}"}}

event: content_block_stop
data: {"type":"content_block_stop","index":1}

event: some_future_event
data: {"type":"some_future_event"}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"tool_use","stop_sequence":null},"usage":{"output_tokens":89}}

event: message_stop
data: {"type":"message_stop"}
`;

export function accumulate(raw, onText = () => {}) {
  const blocks = []; let stopReason = null, usage = {}, error = null;
  for (const chunk of raw.split("\n\n")) {
    const dataLine = chunk.split("\n").find((l) => l.startsWith("data: "));
    if (!dataLine) continue;
    const ev = JSON.parse(dataLine.slice(6));
    switch (ev.type) {
      case "message_start": usage = { ...ev.message.usage }; break;
      case "content_block_start": blocks[ev.index] = { ...ev.content_block, _json: "" }; break;
      case "content_block_delta":
        if (ev.delta.type === "text_delta") { blocks[ev.index].text += ev.delta.text; onText(ev.delta.text); }
        else if (ev.delta.type === "input_json_delta") blocks[ev.index]._json += ev.delta.partial_json;
        break; // thinking_delta / signature_delta: keep the block unchanged and pass it back as-is
      case "content_block_stop": {
        const b = blocks[ev.index];
        if (b.type === "tool_use") b.input = b._json ? JSON.parse(b._json) : {}; // parse once the block is complete
        delete b._json; break;
      }
      case "message_delta": stopReason = ev.delta.stop_reason; usage = { ...usage, ...ev.usage }; break;
      case "error": error = ev.error; break; // e.g. overloaded_error (HTTP 529 equivalent)
      default: break; // ping, message_stop, and new event types must be ignored gracefully (versioning policy)
    }
  }
  return { content: blocks, stopReason, usage, error };
}

const forwarded = [];
const msg = accumulate(RAW, (t) => forwarded.push(t));
console.log("Text forwarded to the browser:", forwarded.join(""));
console.log("stop_reason:", msg.stopReason, "· usage:", msg.usage);
const tool = msg.content.find((b) => b.type === "tool_use");
console.log("Tool call:", tool.name, tool.input);
assert.equal(msg.stopReason, "tool_use");
assert.deepEqual(tool.input, { location: "San Francisco, CA" });
assert.equal(msg.usage.output_tokens, 89);

// Rules before running any tool (claude-messages-api skill):
const mayRunTools = (m) => m.stopReason === "tool_use" && !m.error; // never on "refusal" or "max_tokens"
assert.equal(mayRunTools(msg), true);
assert.equal(mayRunTools({ ...msg, stopReason: "max_tokens" }), false);
assert.equal(mayRunTools({ ...msg, stopReason: "refusal" }), false);

const err = accumulate(`event: error\ndata: {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}}\n\n`);
assert.equal(err.error.type, "overloaded_error");
console.log("Stream accumulator handles text, tool input JSON, unknown events and errors.");
