// GET /api/console/agents → 200 { agents: [{ name, persona, model, personality }] }
// Session + same-origin required. The system prompt, tools and skills never leave the server here.
import type { Config, Context } from "@netlify/functions";
import { getAgents, toPublicAgent, type AgentDefinition } from "./_lib/agents";
import { defaultDeps, type ConsoleDeps } from "./_lib/blobs";
import { guardConsoleRequest } from "./_lib/csrf";
import { json, methodNotAllowed, toErrorResponse } from "./_lib/errors";

export async function handleAgents(
  req: Request,
  deps: ConsoleDeps,
  load: () => Promise<AgentDefinition[]> = getAgents,
): Promise<Response> {
  try {
    if (req.method !== "GET") return methodNotAllowed(["GET"]);
    const auth = await guardConsoleRequest(req, deps);
    if (!auth.ok) return auth.response;
    const agents = (await load()).map(toPublicAgent);
    return json({ agents });
  } catch (err) {
    return toErrorResponse(err, "console-agents");
  }
}

export default async (req: Request, _context: Context) => handleAgents(req, defaultDeps());

export const config: Config = {
  path: "/api/console/agents",
  method: ["GET"],
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
