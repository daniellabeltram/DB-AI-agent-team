// Chat with one agent (docs/04 §2 and §7). History lives in sessionStorage (last 20 messages) and is sent with
// each request. While a reply streams, the log is aria-busy and shows plain text; when it ends, the reply is
// rendered as sanitized Markdown and "Response complete" is announced once (not every token).
import { ApiError, createJob, streamChat } from "./api";
import { clear, h, uid } from "./dom";
import type { ConsoleContext, View, ViewRender } from "./main";
import { renderMarkdown } from "./markdown";
import { modelLabel } from "./view-agents";

export interface StoredMessage {
  role: "user" | "assistant";
  content: string;
}

export const MAX_HISTORY = 20;
export const MAX_MESSAGE_CHARS = 8000;
export const MAX_TASK_CHARS = 4000;
const storageKey = (agent: string) => `console-chat:${agent}`;

export function loadHistory(agent: string): StoredMessage[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(storageKey(agent)) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((m): m is StoredMessage => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.length > 0)
      .slice(-MAX_HISTORY);
  } catch {
    return [];
  }
}

export function saveHistory(agent: string, messages: StoredMessage[]): void {
  try {
    sessionStorage.setItem(storageKey(agent), JSON.stringify(messages.slice(-MAX_HISTORY)));
  } catch {
    // Storage full or blocked: the chat still works for this page view.
  }
}

/** What the server accepts: alternating turns that start and end with the user. */
export function requestMessages(history: StoredMessage[]): StoredMessage[] {
  let out = history.slice(-MAX_HISTORY);
  while (out.length && out[0]!.role !== "user") out = out.slice(1);
  const fixed: StoredMessage[] = [];
  for (const m of out) {
    const prev = fixed[fixed.length - 1];
    if (prev && prev.role === m.role) prev.content = `${prev.content}\n\n${m.content}`.slice(0, MAX_MESSAGE_CHARS);
    else fixed.push({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) });
  }
  return fixed;
}

export const renderChat: ViewRender = (ctx: ConsoleContext, view: View) => {
  if (view.name !== "chat") return;
  const agent = ctx.agents.find((a) => a.name === view.agent);
  const back = h("button", { class: "btn btn--secondary", text: "All agents", attrs: { type: "button" }, on: { click: () => ctx.go({ name: "agents" }) } });
  if (!agent) {
    ctx.view.append(back, h("h2", { text: "Agent not found", attrs: { tabindex: "-1" } }), h("p", { text: "That agent isn't in this deploy." }));
    return;
  }
  const title = agent.persona ? `${agent.persona} (${agent.name})` : agent.name;
  const history = loadHistory(agent.name);
  const abort = new AbortController();

  const log = h("div", { class: "console-log", attrs: { role: "log", "aria-label": `Conversation with ${title}`, tabindex: "0" } });
  const textareaId = uid("console-message");
  const noteId = uid("console-message-note");
  const textarea = h("textarea", { class: "input console-compose__input", attrs: { id: textareaId, rows: "4", maxlength: String(MAX_MESSAGE_CHARS), "aria-describedby": noteId } });
  const send = h("button", { class: "btn btn--primary", text: "Send", attrs: { type: "submit" } });
  const asJob = h("button", { class: "btn btn--secondary", text: "Run as job", attrs: { type: "button" } });
  const clearBtn = h("button", { class: "btn btn--secondary", text: "Clear chat", attrs: { type: "button" } });
  const formError = h("p", { class: "inline-error", attrs: { role: "alert" } });
  formError.hidden = true;
  const form = h("form", { class: "stack console-compose" },
    h("div", { class: "field" },
      h("label", { class: "field__label", text: `Message ${agent.persona ?? agent.name}`, attrs: { for: textareaId } }),
      h("p", { class: "field__hint", attrs: { id: noteId }, text: "Don't paste client names, emails, phone numbers or notes here. \"Run as job\" lets the agent read the code and propose a change." }),
      textarea, formError),
    h("div", { class: "row" }, send, asJob, clearBtn));

  ctx.view.append(
    back,
    h("h2", { text: `Chat with ${title}`, attrs: { tabindex: "-1" } }),
    h("p", { class: "text-footnote text-secondary", text: `${modelLabel(agent.model)} · short answers (chat can't read files)` }),
    log, form,
  );

  const bubble = (role: StoredMessage["role"]) => {
    const body = h("div", { class: "console-msg__body" });
    const el = h("div", { class: `console-msg console-msg--${role}` },
      h("p", { class: "console-msg__who text-footnote", text: role === "user" ? "You" : agent.persona ?? agent.name }), body);
    log.append(el);
    return { el, body };
  };
  const showMessage = (m: StoredMessage) => {
    const { body } = bubble(m.role);
    if (m.role === "assistant") body.append(renderMarkdown(m.content));
    else body.textContent = m.content;
  };
  history.forEach(showMessage);
  log.scrollTop = log.scrollHeight;

  let busy = false;
  const setBusy = (b: boolean) => {
    busy = b;
    for (const btn of [send, asJob, clearBtn]) {
      if (b) btn.setAttribute("aria-disabled", "true");
      else btn.removeAttribute("aria-disabled");
    }
    log.setAttribute("aria-busy", String(b));
  };
  const fieldError = (msg: string | null) => {
    formError.textContent = msg ?? "";
    formError.hidden = !msg;
  };

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const text = textarea.value.trim();
    if (!text) return fieldError("Write a message first.");
    fieldError(null);
    const userMsg: StoredMessage = { role: "user", content: text };
    history.push(userMsg);
    saveHistory(agent.name, history);
    showMessage(userMsg);
    textarea.value = "";
    setBusy(true);
    const { el, body } = bubble("assistant");
    let reply = "";
    let outcome = "error" as "done" | "refused" | "error";
    let errorMessage = "";
    let fallbackModel: string | undefined;
    try {
      await streamChat(agent.name, requestMessages(history), {
        onText: (t) => {
          reply += t;
          body.textContent = reply;
          log.scrollTop = log.scrollHeight;
        },
        onDone: (d) => {
          outcome = d.stopReason === "refusal" ? "refused" : "done";
          fallbackModel = d.fallbackModel;
          if (d.stopReason === "max_tokens") reply += "\n\n*(The reply hit the length limit.)*";
        },
        onError: (message) => {
          outcome = "error";
          errorMessage = message;
        },
      }, AbortSignal.any([abort.signal, AbortSignal.timeout(65_000)]));
    } catch (err) {
      if (abort.signal.aborted) return;
      outcome = "error";
      errorMessage = err instanceof ApiError ? err.message : "The agent couldn't answer just now. Please try again.";
    }
    clear(body);
    if (outcome === "done" && reply.trim()) {
      body.append(renderMarkdown(reply));
      if (fallbackModel) body.append(h("p", { class: "text-footnote text-secondary", text: `Answered by a fallback model (${modelLabel(fallbackModel)}).` }));
      history.push({ role: "assistant", content: reply });
      saveHistory(agent.name, history);
      ctx.announce("Response complete.");
    } else {
      // A refusal or a failure: partial text is incomplete, so it's discarded (refusals guide) and the
      // user's message is taken back out of the history so the next try alternates correctly.
      el.classList.add("console-msg--error");
      body.textContent = outcome === "refused"
        ? "The model declined to answer this. Try rephrasing the request."
        : errorMessage || "The agent couldn't answer just now. Please try again.";
      history.pop();
      saveHistory(agent.name, history);
      textarea.value = text;
      ctx.announce(body.textContent);
    }
    setBusy(false);
    ctx.refreshBudget();
    log.scrollTop = log.scrollHeight;
  });

  textarea.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) form.requestSubmit();
  });

  asJob.addEventListener("click", async () => {
    if (busy) return;
    const task = textarea.value.trim() || [...history].reverse().find((m) => m.role === "user")?.content || "";
    if (!task) return fieldError("Describe the task in the message box first.");
    if (task.length > MAX_TASK_CHARS) return fieldError(`A job task can be up to ${MAX_TASK_CHARS} characters.`);
    fieldError(null);
    setBusy(true);
    try {
      const { jobId } = await createJob(agent.name, task);
      ctx.go({ name: "job", jobId });
    } catch (err) {
      setBusy(false);
      fieldError(err instanceof ApiError ? err.message : "The job couldn't be started. Please try again.");
    }
  });

  clearBtn.addEventListener("click", () => {
    if (busy) return;
    history.length = 0;
    saveHistory(agent.name, history);
    clear(log);
    ctx.announce("Chat cleared.");
    textarea.focus();
  });

  return () => abort.abort();
};
