// Router and start-up. Public pages are in this bundle so they work offline; the console is a lazy chunk.
import "./zod-setup";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import { COPY } from "./content/copy";
import { append, h } from "./components/dom";
import { mountShell, type Shell } from "./components/layout";
import { initTheme } from "./components/theme";
import { mountResendBanner, type ResendHandle } from "./components/resend-banner";
import { UI } from "./components/ui-text";
import { registerServiceWorker } from "./offline/register-sw";
import { renderAuth, isAuthRoute } from "./pages/auth";
import { renderBook } from "./pages/book";
import type { PageContext, PageHandle, PageRender } from "./pages/context";
import { renderConsole } from "./pages/console";
import { renderDepositReceived } from "./pages/deposit-received";
import { renderHome } from "./pages/home";
import { renderNotFound } from "./pages/not-found";
import { renderPlanner } from "./pages/planner";
import { renderPortfolio } from "./pages/portfolio";
import { renderPrivacy } from "./pages/privacy";
import { renderQuestionnaire } from "./pages/questionnaire";

const ROUTES: ReadonlyArray<{ match: (p: string) => boolean; render: PageRender }> = [
  { match: (p) => p === "/", render: renderHome },
  { match: (p) => p === "/book", render: renderBook },
  { match: (p) => p === "/planner", render: renderPlanner },
  { match: (p) => p === "/portfolio", render: renderPortfolio },
  { match: (p) => p === "/questionnaire", render: renderQuestionnaire },
  { match: (p) => p === "/booking/deposit-received", render: renderDepositReceived },
  { match: (p) => p === "/privacy", render: renderPrivacy },
  { match: isAuthRoute, render: renderAuth },
];

function normalize(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

function start(app: HTMLElement): void {
  initTheme(); // public/theme-init.js already applied a saved choice before first paint; this is the fallback
  const path = normalize(location.pathname);
  if (path === "/console" || path.startsWith("/console/")) {
    void renderConsole(app);
    return;
  }

  const shell: Shell = mountShell(app);
  const resend: ResendHandle = mountResendBanner(shell.banners);
  let handle: PageHandle | void;
  let currentPath = "";
  let first = true;

  const render = (): void => {
    handle?.cleanup?.();
    handle = undefined;
    currentPath = normalize(location.pathname);
    shell.main.replaceChildren();
    shell.setMainClass("page");
    shell.setTabBarHidden(false);
    shell.setCurrent(currentPath);
    const ctx: PageContext = {
      shell,
      path: currentPath,
      query: new URLSearchParams(location.search),
      navigate,
      initial: first,
    };
    const route = ROUTES.find((r) => r.match(currentPath));
    handle = (route?.render ?? renderNotFound)(ctx);
    resend.setActive(currentPath === "/" || currentPath === "/book");
    // Client-side navigation moves focus to the h1. A full load of the Stripe return page does too (R1).
    if (!first) window.scrollTo(0, 0);
    if (!first || currentPath === "/booking/deposit-received") shell.main.querySelector<HTMLElement>("h1")?.focus();
    first = false;
  };

  function navigate(to: string, opts: { replace?: boolean } = {}): void {
    if (opts.replace) history.replaceState({}, "", to);
    else history.pushState({}, "", to);
    render();
  }

  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const anchor = (e.target as Element | null)?.closest?.("a[data-link]");
    if (!(anchor instanceof HTMLAnchorElement) || anchor.target) return;
    const url = new URL(anchor.href, location.href);
    if (url.origin !== location.origin) return;
    e.preventDefault();
    navigate(`${url.pathname}${url.search}`);
  });

  window.addEventListener("popstate", (e) => {
    if (normalize(location.pathname) === currentPath && handle?.onPopState?.(e.state)) return;
    render();
  });

  render();

  // Service worker: registered once. An update shows "Update available" with a Reload button.
  void registerServiceWorker({
    onUpdateReady: (sw) => {
      const reload = h("button", { type: "button", class: "btn btn--secondary" }, UI.update.reload);
      reload.addEventListener("click", () => sw.applyUpdate());
      append(shell.banners, h("section", { class: "banner banner--info", role: "status", "aria-label": UI.update.label }, h("p", { class: "banner__title" }, UI.update.text), reload));
    },
    onDraftsSent: (sent) => {
      if (sent > 0) append(shell.banners, h("p", { class: "banner banner--info", role: "status" }, COPY.wizard.offline.sentNeedsPay));
    },
  });
}

const root = document.getElementById("app");
if (root) start(root);
