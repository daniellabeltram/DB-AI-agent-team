// Lazy loader for the client account pages (/login, /signup, /account, /account/profile, /auth/*). The auth code, its copy and
// supabase-js are their own chunk: they are reached only through this dynamic import(), never from the main
// bundle's static imports (same pattern as pages/console.ts). The pages render into the normal shell.
import { h } from "../components/dom";
import { pageTitle, UI } from "../components/ui-text";
import type { PageContext, PageHandle } from "./context";

/** The paths the auth chunk answers. Kept here as plain strings so this file imports nothing from src/auth. */
export function isAuthRoute(path: string): boolean {
  return path === "/login" || path === "/signup" || path === "/account" || path === "/account/profile" || path.startsWith("/auth/");
}

export function renderAuth(ctx: PageContext): PageHandle {
  document.title = pageTitle("Loading");
  const main = ctx.shell.main;
  main.appendChild(h("p", { role: "status" }, UI.authLoading));
  let cleanup: (() => void) | undefined;
  let gone = false;
  // Email-link pages: take token_hash out of the address bar before the chunk loads, even if it never loads (N-4).
  // ctx.query already holds the values the page needs. The fragment stays for mountAuthPage, which checks it and strips it (GOOGLE-1).
  if (ctx.path.startsWith("/auth/") && location.search !== "") history.replaceState(history.state, "", location.pathname + location.hash);
  void import("../auth/pages/index")
    .then(({ mountAuthPage }) => {
      if (gone) return;
      main.replaceChildren();
      const page = mountAuthPage(ctx.path, main, { navigate: ctx.navigate, query: ctx.query, initial: ctx.initial });
      cleanup = page.cleanup;
      return page.ready;
    })
    .catch(() => {
      if (gone) return;
      main.replaceChildren(h("p", { role: "alert" }, UI.authFailed));
    });
  return {
    cleanup() {
      gone = true;
      cleanup?.();
    },
  };
}
