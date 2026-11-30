/**
 * PhotobookingTeam contracts, v1 (owner: software-architect; prose in docs/api.md).
 *
 * This file holds the contract pieces that have no other home: the Netlify Forms field lists, the
 * booking enums, and the HTTP request and response shapes. Values that already have an owner module
 * are imported from it, not copied:
 *   prices, PACKAGE_IDS, EVENT_MIN/MAX_HOURS, DEPOSIT_PERCENT → ./pricing   (payments-stripe-expert)
 *   LOCATION_IDS, presets                                      → ./locations (api-integration-open-meteo)
 *   BOOKING_REF_PATTERN                                         → ./booking-ref
 *   Florida dates (todayInFlorida, isValidYmd, addDays), sun    → ./golden-hour
 *   Blobs keys and record shapes                                → netlify/functions/_lib/blobs.ts, auth.ts, budget.ts
 *
 * Pure: no DOM, no fetch, no env, no runtime imports. Compiles under both tsconfigs.
 *
 * Trust boundary (docs/api.md §1): this file can be changed by Agent Console proposals. Console code
 * (src/console/**, netlify/functions/console-*, agent-job-background, _lib/**) may only `import type`
 * from it. A changed type can then only break the typecheck, and so the build (ADR-008). It can't
 * change runtime behavior.
 */
import type { Confidence, SunSummary } from "./golden-hour";
import type { LocationId } from "./locations";
import type { ScoreResult, ScoreSample } from "./score";

export const CONTRACT_VERSION = "1.0.0";

/* ------------------------------------------------------------------ */
/* Booking enums and limits (C-1 values not owned elsewhere)              */
/* ------------------------------------------------------------------ */

/** A "specific" start time has no field of its own. It goes at the start of `notes`: "Preferred time: 5:30 PM." */
export const TIME_OF_DAY = ["sunrise", "evening", "flexible", "specific"] as const;
export type TimeOfDay = (typeof TIME_OF_DAY)[number];

export const CONTACT_METHODS = ["email", "phone", "text"] as const;
export type ContactMethod = (typeof CONTACT_METHODS)[number];

/** `pets`, and the ticked value of `terms_accepted` and `consent` ("yes") */
export const YES_NO = ["yes", "no"] as const;
export type YesNo = (typeof YES_NO)[number];

/** Questionnaire: where the session happens. Evidence for the weather-move rule (D-007 open question 4). */
export const INDOOR_OUTDOOR = ["outdoor", "indoor", "both"] as const;
export type IndoorOutdoor = (typeof INDOOR_OUTDOOR)[number];

/** D-007 price list: Family is "up to 6 people" (adults + children). */
export const FAMILY_MAX_PEOPLE = 6;
export const NOTES_MAX_LENGTH = 2000;
export const QUESTIONNAIRE_TEXT_MAX_LENGTH = 1000;
/** Booking dates run from tomorrow to today + this many years, in Florida time. */
export const BOOKING_MAX_YEARS_AHEAD = 1;

/* ------------------------------------------------------------------ */
/* Netlify Forms field lists                                            */
/* ------------------------------------------------------------------ */

export const BOOKING_FORM_NAME = "booking";
export const QUESTIONNAIRE_FORM_NAME = "questionnaire";
export type FormName = typeof BOOKING_FORM_NAME | typeof QUESTIONNAIRE_FORM_NAME;

/**
 * C-1, in order. Blueprint (index.html) == Zod schema keys (booking-schema.ts) == guard list (tests/guards).
 * `form-name` is added at submit time and isn't a field.
 */
export const BOOKING_FIELDS = [
  "bot-field",
  "subject",
  "booking_ref",
  "package",
  "event_hours",
  "total_cents",
  "deposit_cents",
  "balance_cents",
  "terms_accepted",
  "preferred_date",
  "backup_date",
  "time_of_day",
  "location",
  "adults",
  "children",
  "pets",
  "name",
  "name_pronunciation",
  "email",
  "phone",
  "contact_method",
  "purpose",
  "notes",
  "consent",
  "forecast_score_shown",
] as const;
export type BookingField = (typeof BOOKING_FIELDS)[number];

/**
 * Stage 2 pre-session questionnaire (docs/01 §5), pinned by software-architect in Wave 1.
 * The netlify-engineer adds the matching `questionnaire` blueprint in Wave 2.
 *
 * PII-light by design (privacy-pii skill):
 * - No name, email or phone. The booking already has them, and `booking_ref` joins the two submissions.
 * - `people`: first names, how to say them, and children's ages (not dates of birth).
 * - `comfort_needs`: practical needs only (walking, seating, breaks, nap or feeding times). The UI asks
 *   for no medical details.
 * - No venue-contact or guest-list fields. Daniella gets those by email when she needs them.
 * - The four prefilled fields come from the link Daniella sends, which holds no personal data
 *   (QUESTIONNAIRE_QUERY). The client confirms them (WCAG 2.2 SC 3.3.7).
 */
export const QUESTIONNAIRE_FIELDS = [
  "bot-field",
  "subject",
  "booking_ref",
  "package",
  "preferred_date",
  "location",
  "people",
  "must_have_shots",
  "avoid",
  "wardrobe",
  "comfort_needs",
  "indoor_outdoor",
  "event_timeline",
  "deadline",
  "notes",
  "consent",
] as const;
export type QuestionnaireField = (typeof QUESTIONNAIRE_FIELDS)[number];

/** Query parameter → prefilled field: /questionnaire?ref=PB-20261221-K7Q3&package=family&date=2026-12-21&location=key-biscayne */
export const QUESTIONNAIRE_QUERY = {
  ref: "booking_ref",
  package: "package",
  date: "preferred_date",
  location: "location",
} as const satisfies Record<string, QuestionnaireField>;

/* ------------------------------------------------------------------ */
/* C-3 Forecast (adopted from the Wave 1 build: netlify/functions/forecast.mts) */
/* GET /api/forecast?location=<LocationId>&date=YYYY-MM-DD               */
/* ------------------------------------------------------------------ */

/** Florida local time, minute precision, no offset: "2026-12-21T17:32" (Open-Meteo with timezone=America/New_York). */
export type LocalDateTime = string;

/** sunrise, sunset, goldenStart (+6°), goldenEnd (−4°), blueEnd (−8°) as LocalDateTime; azimuthSunset in degrees from north. */
export type ForecastSun = SunSummary;

/** One hour in the scoring window. visibilityKm is rounded to 0.1 km. */
export type ForecastHour = ScoreSample & { time: LocalDateTime };

export type ForecastScore = ScoreResult;
export type ForecastConfidence = Confidence;

export interface ForecastAttribution {
  text: string;
  url: string;
  license: "CC BY 4.0";
  licenseUrl: string;
  /** True only when OPEN_METEO_API_KEY (a paid plan) is configured */
  commercialPlan: boolean;
}

/**
 * 200. For lead 0..15 days: the scored evening window. For lead 16..731: `hourly: []`, `score: null`,
 * `confidence.level: "none"` (sun times still work). Cache-Control: public, max-age=900.
 */
export interface ForecastResponse {
  location: LocationId;
  date: string;
  sun: ForecastSun;
  hourly: ForecastHour[];
  score: ForecastScore | null;
  confidence: ForecastConfidence;
  attribution: ForecastAttribution;
}

/**
 * 400 invalid_location | invalid_date | date_in_past | date_too_far · 405 method_not_allowed ·
 * 502 forecast_unavailable (upstream down, bad shape or unknown visibility unit; the body also carries `sun`) ·
 * 429 from Netlify's rate limiter (not our body). Errors are Cache-Control: no-store.
 */
export type ForecastErrorCode =
  | "invalid_location"
  | "invalid_date"
  | "date_in_past"
  | "date_too_far"
  | "method_not_allowed"
  | "forecast_unavailable";

export interface ForecastErrorBody {
  error: { code: ForecastErrorCode; message: string };
  /** Only with forecast_unavailable */
  sun?: ForecastSun;
}

/* ------------------------------------------------------------------ */
/* C-4 Console API (/api/console/*). Type-only for console code.         */
/* ------------------------------------------------------------------ */

/**
 * As built in netlify/functions/_lib/errors.ts (Wave 1). Every console error is
 * `{ error: { code, message } }` with a generic message.
 */
export type ConsoleErrorCode =
  | "invalid_request" // 400
  | "unauthorized" // 401: no or expired session
  | "login_failed" // 401: every login failure, including lockout
  | "forbidden" // 403: Origin or Sec-Fetch-Site check
  | "csrf_failed" // 403
  | "not_found" // 404
  | "method_not_allowed" // 405
  | "conflict" // 409
  | "stale" // 409: main moved under the proposal's files
  | "payload_too_large" // 413
  | "unsupported_media_type" // 415
  | "unprocessable" // 422: e.g. path policy refused
  | "rate_limited" // 429
  | "budget_exhausted" // 429: CLAUDE_DAILY_TOKEN_BUDGET spent (0 = always)
  | "server_error" // 500
  | "upstream_error"; // 502: Claude or GitHub failed

export interface ConsoleErrorBody {
  error: { code: ConsoleErrorCode; message: string };
}

/*
 * Request rules for every console route: the `__Host-session` cookie (except login),
 * `Sec-Fetch-Site: same-origin`, and `Origin` equal to the `URL` env value. State-changing routes
 * (logout, chat, jobs, cancel, approve, reject) also send the `x-csrf-token` header. The token
 * comes from the login response, or after a reload from the readable `__Host-csrf` cookie.
 */

/** POST /api/console/login (built) */
export interface LoginRequest {
  password: string;
}
export interface LoginResponse {
  csrfToken: string;
  /** ISO 8601 UTC, the 8 h absolute limit */
  expiresAt: string;
  /** 1800 (30 min idle) */
  idleTimeoutSeconds: number;
}

/** POST /api/console/logout (built): 204, both cookies cleared, session record deleted. */

/** GET /api/console/agents (built) */
export interface ConsoleAgent {
  /** kebab-case id, e.g. "qa-engineer" */
  name: string;
  /** e.g. "Tess", or null */
  persona: string | null;
  /** Claude API model id */
  model: string;
  /** Markdown of the `## Personality` section. Render it sanitized, never as raw HTML */
  personality: string;
}
export interface AgentsResponse {
  agents: ConsoleAgent[];
}

/* ---- Wave 2 (agent-console-engineer part B): pinned shapes ---- */

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}
/** POST /api/console/chat. History lives in the browser (sessionStorage); the last message is "user". */
export interface ChatRequest {
  agent: string;
  /** At most 20 messages, each up to 8,000 characters (the server may trim further) */
  messages: ChatMessage[];
}
/** text/event-stream frames: `event: <event>\ndata: <JSON of data>\n\n`. Must finish within 60 s. */
export type ChatStreamEvent =
  | { event: "text"; data: string }
  | { event: "done"; data: { stopReason: string; fallbackModel?: string } }
  | { event: "error"; data: { code: ConsoleErrorCode; message: string } };

/** POST /api/console/jobs → 202 CreateJobResponse */
export interface CreateJobRequest {
  agent: string;
  /** Up to 4,000 characters */
  task: string;
}
export interface CreateJobResponse {
  jobId: string;
}

export type JobStatus = "queued" | "running" | "continuing" | "done" | "failed" | "cancelled";

export interface JobEvent {
  seq: number;
  /** ISO 8601 UTC */
  t: string;
  type: "info" | "tool" | "text" | "error";
  text: string;
}

/** GET /api/console/jobs/:id?after=<seq>: events with seq > after, oldest first */
export interface JobView {
  jobId: string;
  agent: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  events: JobEvent[];
  /** Pass it as `after` on the next poll */
  lastSeq: number;
  proposalId?: string;
  /** Generic reason when failed: "too long" | "stalled" | "budget" | "error" */
  error?: string;
}

/** POST /api/console/jobs/:id/cancel → 200 */
export interface CancelJobResponse {
  jobId: string;
  cancelRequested: true;
}

/** Background invocation: POST /.netlify/functions/agent-job-background with header x-job-secret. Nothing else in the body (256 KB rule). */
export interface JobInvokePayload {
  jobId: string;
}

export type ProposalStatus = "pending" | "approved" | "rejected" | "stale" | "failed";
export type ProposedFileAction = "create" | "update" | "delete";

/** S-8: computed on the server from the paths, never by the agent */
export type ProposalBanner = "booking_payment_flow" | "agent_team";

/** GET /api/console/proposals/:id */
export interface ProposalView {
  id: string;
  agent: string;
  summary: string;
  files: Array<{ path: string; action: ProposedFileAction; bytes: number }>;
  /** Unified diff. Show it as escaped text only */
  diff: string;
  baseCommitSha: string;
  status: ProposalStatus;
  banners: ProposalBanner[];
  createdAt: string;
  commitSha?: string;
}

/** POST /api/console/proposals/:id/approve: CSRF + step-up password (owner default: on) */
export interface ApproveRequest {
  password: string;
}
export interface ApproveResponse {
  status: "approved";
  commitSha: string;
  /** https://github.com/<owner>/<repo>/commit/<sha> */
  commitUrl: string;
}

/** POST /api/console/proposals/:id/reject */
export interface RejectRequest {
  /** Optional, up to 500 characters. It can be sent back to the agent */
  reason?: string;
}
export interface RejectResponse {
  status: "rejected";
}
