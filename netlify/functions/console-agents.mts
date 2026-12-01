// GET /api/console/agents → 200 { agents: [{ name, persona, model, personality }], budget: { day, used, limit } }
// Session + same-origin required. The system prompt, tools and skills never leave the server here.
import type { Config, Context } from "@netlify/functions";
import { getAgents, toPublicAgent, type AgentDefinition } from "./_lib/agents.ts";
import { defaultDeps, type ConsoleDeps } from "./_lib/blobs.ts";
import { getBudgetStatus } from "./_lib/budget.ts";
import { guardConsoleRequest } from "./_lib/csrf.ts";
import { json, methodNotAllowed, toErrorResponse } from "./_lib/errors.ts";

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
    // Today's token use for the console header (llm-cost-control skill: "tokens used versus the budget").
    const { day, used, limit } = await getBudgetStatus(deps);
    return json({ agents, budget: { day, used, limit } });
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
