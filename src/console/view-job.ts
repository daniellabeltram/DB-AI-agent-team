// One job: status, progress events (polled every 2.5 s while it runs, then stopped), Cancel, and a link to the
// proposal when it's ready. Event text from the agent is rendered as sanitized Markdown; the rest as text.
import type { JobEvent, JobView } from "../lib/contracts";
import { ApiError, cancelJob, getJob } from "./api";
import { h } from "./dom";
import type { ConsoleContext, View, ViewRender } from "./main";
import { renderMarkdown } from "./markdown";

export const POLL_MS = 2500;
const FINISHED = new Set(["done", "failed", "cancelled"]);

export const STATUS_TEXT: Readonly<Record<string, string>> = {
  queued: "Waiting to start",
  running: "Working",
  continuing: "Working (continuing in a fresh run)",
  done: "Finished",
  failed: "Stopped",
  cancelled: "Cancelled",
};

export const ERROR_TEXT: Readonly<Record<string, string>> = {
  "too long": "It ran out of steps or time.",
  stalled: "It stopped responding.",
  budget: "The daily AI budget ran out.",
  refused: "The model declined the task.",
  error: "Something went wrong.",
};

export const renderJob: ViewRender = (ctx: ConsoleContext, view: View) => {
  if (view.name !== "job") return;
  const jobId = view.jobId;
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let after = -1;
  let lastStatus = "";

  const back = h("button", { class: "btn btn--secondary", text: "All agents", attrs: { type: "button" }, on: { click: () => ctx.go({ name: "agents" }) } });
  const heading = h("h2", { text: "Job", attrs: { tabindex: "-1" } });
  const status = h("p", { class: "console-status", attrs: { role: "status" } });
  const events = h("ol", { class: "console-events", attrs: { "aria-label": "Progress", "aria-live": "off" } });
  const actions = h("div", { class: "row" });
  const cancel = h("button", { class: "btn btn--secondary", text: "Cancel job", attrs: { type: "button" } });
  const problem = h("p", { class: "inline-error", attrs: { role: "alert" } });
  problem.hidden = true;
  ctx.view.append(back, heading, status, actions, problem, events);

  const addEvent = (e: JobEvent) => {
    const time = new Date(e.t);
    const li = h("li", { class: `console-event console-event--${e.type}` },
      h("time", { class: "text-footnote text-secondary", attrs: { datetime: e.t }, text: Number.isNaN(time.getTime()) ? "" : time.toLocaleTimeString() }));
    const body = h("div", { class: "console-event__body" });
    if (e.type === "text") body.append(renderMarkdown(e.text));
    else body.textContent = e.text;
    li.append(body);
    events.append(li);
  };

  const showState = (job: JobView) => {
    const agent = ctx.agents.find((a) => a.name === job.agent);
    heading.textContent = `Job for ${agent?.persona ?? job.agent}`;
    const label = STATUS_TEXT[job.status] ?? job.status;
    const why = job.status === "failed" && job.error ? ` ${ERROR_TEXT[job.error] ?? ""}` : "";
    const text = job.cancelRequested && !FINISHED.has(job.status) ? `${label} (cancel requested)` : `${label}.${why}`;
    if (status.textContent !== text) status.textContent = text;
    actions.replaceChildren();
    if (!FINISHED.has(job.status) && !job.cancelRequested) actions.append(cancel);
    if (job.proposalId) {
      const id = job.proposalId;
      actions.append(h("button", { class: "btn btn--primary", text: "Review the proposal", attrs: { type: "button" }, on: { click: () => ctx.go({ name: "proposal", id }) } }));
    }
    if (job.status !== lastStatus && FINISHED.has(job.status)) {
      ctx.announce(`Job ${label.toLowerCase()}.${job.proposalId ? " A proposal is ready to review." : ""}`);
      ctx.refreshBudget();
    }
    lastStatus = job.status;
  };

  const poll = async () => {
    timer = undefined;
    try {
      const job = await getJob(jobId, after, AbortSignal.any([abort.signal, AbortSignal.timeout(15_000)]));
      for (const e of job.events) addEvent(e);
      after = Math.max(after, job.lastSeq);
      showState(job);
      problem.hidden = true;
      if (!FINISHED.has(job.status) && !abort.signal.aborted) timer = setTimeout(poll, POLL_MS);
    } catch (err) {
      if (abort.signal.aborted) return;
      if (err instanceof ApiError && err.status === 404) {
        status.textContent = "That job doesn't exist.";
        return;
      }
      if (err instanceof ApiError && err.status === 401) return;
      problem.textContent = err instanceof ApiError ? err.message : "Couldn't check the job. Retrying…";
      problem.hidden = false;
      timer = setTimeout(poll, POLL_MS * 2);
    }
  };

  cancel.addEventListener("click", async () => {
    cancel.setAttribute("aria-disabled", "true");
    try {
      await cancelJob(jobId);
      ctx.announce("Cancel requested.");
    } catch (err) {
      problem.textContent = err instanceof ApiError ? err.message : "Couldn't cancel. Please try again.";
      problem.hidden = false;
    }
    cancel.removeAttribute("aria-disabled");
    if (timer) clearTimeout(timer);
    void poll();
  });

  void poll();
  return () => {
    abort.abort();
    if (timer) clearTimeout(timer);
  };
};
