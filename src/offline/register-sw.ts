// Registers /sw.js (production builds only) and powers the "Update available -> Reload" flow.
// Piper calls registerServiceWorker() once from src/main.ts.

export interface SwRegistration {
  /** Tell the waiting worker to activate; the page reloads when the new worker takes control. */
  applyUpdate(): void;
}

export interface SwOptions {
  /** Show "Update available" with a Reload button that calls applyUpdate(). */
  onUpdateReady: (r: SwRegistration) => void;
  /** Called when drafts were sent by Background Sync while the page was open. */
  onDraftsSent?: (sent: number) => void;
}

export async function registerServiceWorker(opts: SwOptions): Promise<SwRegistration | null> {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return null;
  const sw = navigator.serviceWorker;
  const hadController = Boolean(sw.controller);

  const reg = await sw.register("/sw.js", { scope: "/" });
  let reloading = false;
  const api: SwRegistration = {
    applyUpdate() {
      reg.waiting?.postMessage({ type: "SKIP_WAITING" });
    },
  };
  sw.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return; // first install: nothing to reload
    reloading = true;
    location.reload();
  });
  sw.addEventListener("message", (e: MessageEvent) => {
    const d = e.data as { type?: string; sent?: number } | null;
    if (d?.type === "drafts-sent") opts.onDraftsSent?.(d.sent ?? 0);
  });

  const announce = () => {
    if (reg.waiting && sw.controller) opts.onUpdateReady(api);
  };
  announce();
  reg.addEventListener("updatefound", () => {
    const next = reg.installing;
    next?.addEventListener("statechange", () => {
      if (next.state === "installed") announce();
    });
  });
  return api;
}
