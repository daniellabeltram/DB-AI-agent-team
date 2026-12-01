// Daily Claude token budget (S-6; llm-cost-control skill).
// Counts input + output + cache_read + cache_creation tokens per call into `budget/<yyyy-mm-dd>`
// (the owner's day, America/New_York). CLAUDE_DAILY_TOKEN_BUDGET defaults to 0, which refuses every call.
// Usage is recorded after each Claude call and before any tool runs (long-running-jobs skill).
import { keys, updateJSON, type ConsoleDeps } from "./blobs.ts";
import { jsonError } from "./errors.ts";

/** Structural subset of the SDK's `Usage` (fields can be null/absent depending on the call). */
export interface UsageLike {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

export interface BudgetRecord {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  calls: number;
}

export interface BudgetStatus {
  day: string;
  limit: number;
  used: number;
  remaining: number;
  exhausted: boolean;
}

export const BUDGET_TIME_ZONE = "America/New_York";

const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** The total that counts against the budget. */
export function usageTokens(usage: UsageLike | null | undefined): number {
  if (!usage) return 0;
  return n(usage.input_tokens) + n(usage.output_tokens) + n(usage.cache_read_input_tokens) + n(usage.cache_creation_input_tokens);
}

export function recordTotal(r: BudgetRecord | null): number {
  return r ? r.inputTokens + r.outputTokens + r.cacheReadTokens + r.cacheCreationTokens : 0;
}

/** yyyy-mm-dd in the owner's time zone. */
export function budgetDay(nowMs: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: BUDGET_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(nowMs));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Missing, empty, negative or non-numeric → 0 (refuse). */
export function dailyLimit(deps: ConsoleDeps): number {
  const raw = (deps.env("CLAUDE_DAILY_TOKEN_BUDGET") ?? "").trim();
  if (!/^\d{1,12}$/.test(raw)) return 0;
  return Number(raw);
}

export async function getBudgetStatus(deps: ConsoleDeps): Promise<BudgetStatus> {
  const day = budgetDay(deps.now());
  const limit = dailyLimit(deps);
  const hit = await deps.store.getJSON<BudgetRecord>(keys.budget(day));
  const used = recordTotal(hit?.value ?? null);
  return { day, limit, used, remaining: Math.max(0, limit - used), exhausted: used >= limit };
}

/** Call before every Claude request. Returns a 429 Response when the day's budget is spent (or is 0). */
export async function checkBudget(deps: ConsoleDeps): Promise<Response | null> {
  const status = await getBudgetStatus(deps);
  if (!status.exhausted) return null;
  return jsonError(429, "budget_exhausted", "Daily AI budget reached. It resets at midnight (Florida time).");
}

/** Call after every Claude response (including refusals and max_tokens stops), before running tools. */
export async function recordUsage(deps: ConsoleDeps, usage: UsageLike | null | undefined): Promise<BudgetRecord> {
  const day = budgetDay(deps.now());
  return updateJSON<BudgetRecord>(deps.store, keys.budget(day), (cur) => {
    const base = cur ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, calls: 0 };
    return {
      inputTokens: base.inputTokens + n(usage?.input_tokens),
      outputTokens: base.outputTokens + n(usage?.output_tokens),
      cacheReadTokens: base.cacheReadTokens + n(usage?.cache_read_input_tokens),
      cacheCreationTokens: base.cacheCreationTokens + n(usage?.cache_creation_input_tokens),
      calls: base.calls + 1,
    };
  });
}
