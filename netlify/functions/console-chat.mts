// POST /api/console/chat  { agent, messages: [{ role, content }] } → text/event-stream
// Frames: `event: text` (string) · `event: done` { stopReason, fallbackModel? } · `event: error` { code, message }.
// Session + same-origin + CSRF. 404 unknown agent, 429 budget_exhausted (both before the stream starts).
// Chat settings: the agent's model, max_tokens 4,000, effort low, the last 20 messages, no tools.
// The whole reply must end inside Netlify's 60 s sync limit, so the call is aborted at 50 s.
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { buildAgentSystemText, findAgent, type AgentDefinition } from "./_lib/agents.ts";
import { defaultDeps, type ConsoleDeps } from "./_lib/blobs.ts";
import { checkBudget, recordUsage } from "./_lib/budget.ts";
import {
  CHAT_SETTINGS, ClaudeCallError, claudeFromEnv, describeClaudeError, systemBlocks, type ClaudeCaller,
} from "./_lib/claude.ts";
import { guardConsoleRequest } from "./_lib/csrf.ts";
import { consoleHeaders, HttpError, jsonError, logEvent, methodNotAllowed, readJsonBody, toErrorResponse } from "./_lib/errors.ts";

const ChatBody = z.strictObject({
  agent: z.string().min(1).max(64),
  messages: z
    .array(z.strictObject({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(CHAT_SETTINGS.maxMessageChars) }))
    .min(1)
    .max(CHAT_SETTINGS.maxMessages),
});
type ChatMessage = z.infer<typeof ChatBody>["messages"][number];

/** The last 20 messages, starting with a user turn, strictly alternating, ending with the user. */
export function trimHistory(messages: ChatMessage[]): ChatMessage[] | null {
  let out = messages.slice(-CHAT_SETTINGS.maxMessages);
  while (out.length && out[0]!.role !== "user") out = out.slice(1);
  if (out.length === 0 || out[out.length - 1]!.role !== "user") return null;
  for (let i = 1; i < out.length; i++) if (out[i]!.role === out[i - 1]!.role) return null;
  return out;
}

export interface ChatRuntime {
  claude?: ClaudeCaller;
  findAgent?: (name: string) => Promise<AgentDefinition | undefined>;
  agentSystemText?: (agent: AgentDefinition) => Promise<string>;
  deadlineMs?: number;
}

const enc = new TextEncoder();
const frame = (event: string, data: unknown) => enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

export async function handleChat(req: Request, deps: ConsoleDeps, rt: ChatRuntime = {}): Promise<Response> {
  try {
    if (req.method !== "POST") return methodNotAllowed(["POST"]);
    const auth = await guardConsoleRequest(req, deps, { stateChanging: true });
    if (!auth.ok) return auth.response;

    // 20 messages × 8,000 characters, up to 4 bytes each in UTF-8, plus JSON overhead.
    const parsed = ChatBody.safeParse(await readJsonBody(req, 700 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_request", "That message couldn't be sent. Check it and try again.");
    const history = trimHistory(parsed.data.messages);
    if (!history) throw new HttpError(400, "invalid_request", "The conversation must alternate and end with your message.");

    const agent = await (rt.findAgent ?? findAgent)(parsed.data.agent);
    if (!agent) return jsonError(404, "not_found", "That agent doesn't exist.");

    const over = await checkBudget(deps);
    if (over) return over;

    const claude = rt.claude ?? claudeFromEnv(deps);
    const system = systemBlocks(await (rt.agentSystemText ?? buildAgentSystemText)(agent), "chat");
    const deadlineMs = rt.deadlineMs ?? CHAT_SETTINGS.deadlineMs;
    const abort = new AbortController();

    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          try {
            controller.enqueue(frame(event, data));
          } catch {
            // The browser went away; the abort below stops the upstream call.
          }
        };
        const timer = setTimeout(() => abort.abort(), deadlineMs);
        try {
          const result = await claude(
            {
              model: agent.model,
              maxTokens: CHAT_SETTINGS.maxTokens,
              effort: CHAT_SETTINGS.effort,
              system,
              messages: history.map((m) => ({ role: m.role, content: m.content })),
            },
            { onText: (t) => send("text", t), signal: abort.signal, timeoutMs: deadlineMs },
          );
          await recordUsage(deps, result.usage);
          logEvent("chat_done", { agent: agent.name, stopReason: result.stopReason ?? "none", fallback: !!result.fallbackModel });
          send("done", { stopReason: result.stopReason ?? "end_turn", ...(result.fallbackModel ? { fallbackModel: result.fallbackModel } : {}) });
        } catch (err) {
          if (err instanceof ClaudeCallError) await recordUsage(deps, err.usage).catch(() => undefined);
          else logEvent("error", { where: "console-chat-stream", kind: err instanceof Error ? err.name : typeof err });
          const d = describeClaudeError(err);
          send("error", { code: d.code, message: d.message });
        } finally {
          clearTimeout(timer);
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
      cancel() {
        abort.abort();
      },
    });

    return new Response(body, {
      status: 200,
      headers: consoleHeaders({ "content-type": "text/event-stream; charset=utf-8", "x-accel-buffering": "no" }),
    });
  } catch (err) {
    return toErrorResponse(err, "console-chat");
  }
}

export default async (req: Request, _context: Context) => handleChat(req, defaultDeps());

export const config: Config = {
  path: "/api/console/chat",
  method: ["POST"],
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
