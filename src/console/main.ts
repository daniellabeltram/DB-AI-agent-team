// Agent Console entry. Lazy-loaded only on /console by src/pages/console.ts, which calls mountConsole(root).
// The console owns the whole root: a minimal header, the current view, and a footer. Views are kept in the
// query string (?agent=, ?job=, ?proposal=) so a reload or a shared link reopens the same place.
// Deny-listed code: it imports only itself, dompurify and types (ADR-008 decision 5).
import "./console.css";
import type { ConsoleAgent } from "../lib/contracts";
import { ApiError, listAgents, logout, setUnauthorizedHandler, type ConsoleAgents } from "./api";
import { renderAgents } from "./view-agents";
import { renderChat } from "./view-chat";
import { renderJob } from "./view-job";
import { renderLogin } from "./view-login";
import { renderProposal } from "./view-proposal";
import { clear, formatInt, h } from "./dom";

export type View =
  | { name: "agents" }
  | { name: "chat"; agent: string }
  | { name: "job"; jobId: string }
  | { name: "proposal"; id: string };

export interface ConsoleContext {
  /** The view container (inside <main>). */
  view: HTMLElement;
  agents: ConsoleAgent[];
  go: (view: View) => void;
  /** Polite screen-reader announcement. */
  announce: (message: string) => void;
  refreshBudget: () => void;
}

/** A view renders into ctx.view and returns its cleanup (stop polling, abort fetches). */
export type ViewRender = (ctx: ConsoleContext, view: View) => (() => void) | void;

const ID = /^[A-Za-z0-9_-]{1,128}$/;

export function viewFromQuery(search: string): View {
  const q = new URLSearchParams(search);
  const job = q.get("job"), proposal = q.get("proposal"), agent = q.get("agent");
  if (proposal && ID.test(proposal)) return { name: "proposal", id: proposal };
  if (job && ID.test(job)) return { name: "job", jobId: job };
  if (agent && /^[a-z][a-z0-9-]{1,63}$/.test(agent)) return { name: "chat", agent };
  return { name: "agents" };
}

export function queryForView(v: View): string {
  switch (v.name) {
    case "agents": return "";
    case "chat": return `?agent=${encodeURIComponent(v.agent)}`;
    case "job": return `?job=${encodeURIComponent(v.jobId)}`;
    case "proposal": return `?proposal=${encodeURIComponent(v.id)}`;
  }
}

export function mountConsole(root: HTMLElement): void {
  clear(root);
  const announcer = h("div", { class: "visually-hidden", attrs: { role: "status", "aria-live": "polite" } });
  const main = h("main", { class: "page console", attrs: { id: "main" } });
  const footer = h("footer", { class: "page console-footer text-footnote" },
    h("a", { text: "Back to the booking site", attrs: { href: "/" } }));
  root.append(announcer, main, footer);

  const announce = (message: string) => {
    announcer.textContent = "";
    // A fresh text node after a tick makes screen readers repeat identical messages.
    setTimeout(() => (announcer.textContent = message), 50);
  };

  let cleanup: (() => void) | void;
  let signedIn = false;

  const showLogin = (notice?: string) => {
    cleanup?.();
    cleanup = undefined;
    signedIn = false;
    clear(main);
    renderLogin(main, { ...(notice ? { notice } : {}), onSignedIn: () => void startApp(true) });
  };
  setUnauthorizedHandler(() => {
    if (signedIn) showLogin("Your session ended. Sign in again to continue.");
  });

  const startApp = async (focusHeading: boolean) => {
    let data: ConsoleAgents;
    try {
      data = await listAgents();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return showLogin();
      clear(main);
      main.append(h("h1", { text: "Agent Console" }),
        h("p", { class: "banner banner--error", attrs: { role: "alert" }, text: err instanceof ApiError ? err.message : "The console couldn't load." }));
      return;
    }
    signedIn = true;
    clear(main);
    const heading = h("h1", { text: "Agent Console", attrs: { tabindex: "-1" } });
    const budget = h("p", { class: "text-footnote text-secondary console-budget" });
    const signOut = h("button", { class: "btn btn--secondary", text: "Sign out", attrs: { type: "button" } });
    const header = h("header", { class: "console-header" }, h("div", { class: "console-header__title" }, heading, budget), signOut);
    const view = h("div", { class: "console-view" });
    main.append(header, view);

    const showBudget = (b: ConsoleAgents["budget"]) => {
      if (!b) return void (budget.textContent = "");
      budget.textContent = b.limit === 0
        ? "AI budget: 0 tokens a day (chat and jobs are off until CLAUDE_DAILY_TOKEN_BUDGET is set)."
        : `AI use today: ${formatInt(b.used)} of ${formatInt(b.limit)} tokens.`;
    };
    showBudget(data.budget);

    const ctx: ConsoleContext = {
      view,
      agents: data.agents,
      announce,
      go: (v) => {
        history.pushState(null, "", `/console${queryForView(v)}`);
        render(v, true);
      },
      refreshBudget: () => {
        listAgents().then((d) => showBudget(d.budget)).catch(() => undefined);
      },
    };

    const render = (v: View, moveFocus: boolean) => {
      cleanup?.();
      clear(view);
      const fn: ViewRender =
        v.name === "chat" ? renderChat : v.name === "job" ? renderJob : v.name === "proposal" ? renderProposal : renderAgents;
      cleanup = fn(ctx, v);
      if (moveFocus) (view.querySelector<HTMLElement>("h2") ?? heading).focus();
    };

    signOut.addEventListener("click", async () => {
      signOut.setAttribute("aria-disabled", "true");
      try {
        await logout();
      } catch {
        // Even if the server call failed, show the sign-in form; the cookie expires on its own.
      }
      history.replaceState(null, "", "/console");
      showLogin("You're signed out.");
    });

    window.onpopstate = () => {
      if (signedIn) render(viewFromQuery(location.search), true);
    };
    render(viewFromQuery(location.search), false);
    if (focusHeading) heading.focus();
  };

  void startApp(false);
}
