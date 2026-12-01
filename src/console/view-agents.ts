// Agent cards: persona, kebab-case name, model badge and the sanitized `## Personality` Markdown.
// Each card is one large link-like button that opens the chat with that agent.
import type { ConsoleContext, ViewRender } from "./main";
import { h } from "./dom";
import { renderMarkdown } from "./markdown";

export const MODEL_LABELS: Readonly<Record<string, string>> = {
  "claude-opus-5-5": "Opus 5.5",
  "claude-sonnet-5-5": "Sonnet 5.5",
  "claude-haiku-5-5": "Haiku 5.5",
};

export const modelLabel = (id: string) => MODEL_LABELS[id] ?? id;

export const renderAgents: ViewRender = (ctx: ConsoleContext) => {
  ctx.view.append(
    h("h2", { text: "Agents", attrs: { tabindex: "-1" } }),
    h("p", { class: "text-secondary", text: "Chat with an agent, or give it a job. Jobs can propose changes; nothing reaches the live site until you approve it." }),
  );
  if (ctx.agents.length === 0) {
    ctx.view.append(h("p", { class: "banner banner--error", text: "No agents were found in this deploy." }));
    return;
  }
  const list = h("ul", { class: "console-agents", attrs: { role: "list" } });
  for (const a of ctx.agents) {
    const title = a.persona ? `${a.persona} · ${a.name}` : a.name;
    const personality = h("div", { class: "console-agent__personality text-secondary" });
    personality.append(renderMarkdown(a.personality));
    const open = h("button", {
      class: "console-agent__open",
      attrs: { type: "button", "aria-label": `Chat with ${title}` },
      on: { click: () => ctx.go({ name: "chat", agent: a.name }) },
    }, h("span", { class: "console-agent__name", text: title }), h("span", { class: "console-badge", text: modelLabel(a.model) }));
    list.append(h("li", { class: "card console-agent" }, open, personality));
  }
  ctx.view.append(list);
};
