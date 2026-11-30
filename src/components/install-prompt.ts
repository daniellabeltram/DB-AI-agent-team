// Install UI. Mount it ONLY on the deposit-received page (never on first visit or mid-form).
//   Android/Chromium: our own "Install app" button, driven by beforeinstallprompt.
//   iPhone/iPad (not standalone): dismissible "Share, then Add to Home Screen" instructions.
//   Already installed (standalone): nothing. Dismissed: nothing for 30 days.
// Built with DOM APIs only (no innerHTML). Styling comes from base.css classes:
//   .install-prompt, .install-prompt__title, .install-prompt__text, .install-prompt__actions, .btn

export const DISMISS_KEY = "pb-install-dismissed-at";
export const DISMISS_DAYS = 30;

export interface InstallTexts {
  region: string;
  androidTitle: string;
  androidText: string;
  install: string;
  iosTitle: string;
  iosSteps: string;
  dismiss: string;
}

export const DEFAULT_TEXTS: InstallTexts = {
  region: "Install the app",
  androidTitle: "Keep this on your home screen",
  androidText: "Install the app to open your booking and the golden-hour planner in one tap.",
  install: "Install app",
  iosTitle: "Add to your Home Screen",
  iosSteps: "Tap the Share button, then choose Add to Home Screen.",
  dismiss: "Not now",
};

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallMode = "android" | "ios" | "installed" | "dismissed" | "none";

export interface InstallEnv {
  window: Window;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  now?: () => number;
}

export interface InstallController {
  mode(): InstallMode;
  /** Returns "accepted" | "dismissed" | "unavailable". prompt() works once per event. */
  install(): Promise<"accepted" | "dismissed" | "unavailable">;
  dismiss(): void;
  destroy(): void;
}

export function isStandalone(win: Window): boolean {
  const nav = win.navigator as Navigator & { standalone?: boolean };
  return win.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}

export function isIOS(win: Window): boolean {
  const nav = win.navigator;
  if (/iPhone|iPad|iPod/.test(nav.userAgent)) return true;
  return nav.platform === "MacIntel" && nav.maxTouchPoints > 1; // iPadOS reports a Mac UA
}

function dismissedRecently(env: InstallEnv): boolean {
  try {
    const at = Number(env.storage?.getItem(DISMISS_KEY) ?? 0);
    return at > 0 && (env.now ?? Date.now)() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** Logic without any DOM. `onChange` fires when the mode may have changed. */
export function createInstallController(env: InstallEnv, onChange: () => void): InstallController {
  const win = env.window;
  let deferred: BeforeInstallPromptEvent | null = null;
  let hidden = false;

  const onBip = (e: Event) => {
    e.preventDefault(); // no mini-infobar; we show our own button
    deferred = e as BeforeInstallPromptEvent;
    onChange();
  };
  const onInstalled = () => {
    deferred = null;
    hidden = true;
    onChange();
  };
  win.addEventListener("beforeinstallprompt", onBip);
  win.addEventListener("appinstalled", onInstalled);

  const mode = (): InstallMode => {
    if (isStandalone(win)) return "installed";
    if (hidden || dismissedRecently(env)) return "dismissed";
    if (deferred) return "android";
    if (isIOS(win)) return "ios";
    return "none";
  };

  return {
    mode,
    async install() {
      const ev = deferred;
      if (!ev) return "unavailable";
      deferred = null; // can only be used once
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      hidden = true;
      onChange();
      return outcome;
    },
    dismiss() {
      hidden = true;
      try {
        env.storage?.setItem(DISMISS_KEY, String((env.now ?? Date.now)()));
      } catch {
        /* storage blocked: stays dismissed for this page view */
      }
      onChange();
    },
    destroy() {
      win.removeEventListener("beforeinstallprompt", onBip);
      win.removeEventListener("appinstalled", onInstalled);
    },
  };
}

export interface MountOptions {
  texts?: Partial<InstallTexts>;
  env?: InstallEnv;
}

export interface InstallPromptHandle {
  controller: InstallController;
  destroy(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Mount into `container`. Renders nothing when standalone, dismissed, or not installable. */
export function mountInstallPrompt(container: HTMLElement, options: MountOptions = {}): InstallPromptHandle {
  const doc = container.ownerDocument;
  const t: InstallTexts = { ...DEFAULT_TEXTS, ...options.texts };
  const env: InstallEnv = options.env ?? {
    window: doc.defaultView as Window,
    storage: (() => {
      try {
        return doc.defaultView?.localStorage ?? null;
      } catch {
        return null;
      }
    })(),
  };

  const render = () => {
    const m = controller.mode();
    if (m !== "android" && m !== "ios") {
      container.replaceChildren();
      return;
    }
    const box = el(doc, "section", "install-prompt");
    box.setAttribute("aria-labelledby", "install-prompt-title");
    const title = el(doc, "h2", "install-prompt__title", m === "android" ? t.androidTitle : t.iosTitle);
    title.id = "install-prompt-title";
    const text = el(doc, "p", "install-prompt__text", m === "android" ? t.androidText : t.iosSteps);
    const actions = el(doc, "div", "install-prompt__actions");
    if (m === "android") {
      const go = el(doc, "button", "btn btn--primary", t.install);
      go.type = "button";
      go.addEventListener("click", () => void controller.install());
      actions.append(go);
    }
    const no = el(doc, "button", "btn", t.dismiss);
    no.type = "button";
    no.addEventListener("click", () => controller.dismiss());
    actions.append(no);
    box.append(title, text, actions);
    container.replaceChildren(box);
  };

  const controller = createInstallController(env, render);
  render();
  return {
    controller,
    destroy() {
      controller.destroy();
      container.replaceChildren();
    },
  };
}
