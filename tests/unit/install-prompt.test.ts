// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DISMISS_KEY, createInstallController, mountInstallPrompt, type InstallEnv } from "../../src/components/install-prompt";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131";

function fakeWin(o: { ua: string; standalone?: boolean; mq?: boolean; platform?: string; touch?: number }) {
  const h: Record<string, ((e: Event) => void)[]> = {};
  return {
    navigator: { userAgent: o.ua, standalone: o.standalone, platform: o.platform ?? "", maxTouchPoints: o.touch ?? 0 },
    matchMedia: () => ({ matches: o.mq ?? false }),
    addEventListener: (t: string, f: (e: Event) => void) => (h[t] ??= []).push(f),
    removeEventListener: (t: string, f: (e: Event) => void) => (h[t] = (h[t] ?? []).filter((x) => x !== f)),
    fire: (t: string, e: Event | object = {}) => (h[t] ?? []).forEach((f) => f(e as Event)),
    count: (t: string) => (h[t] ?? []).length,
  };
}
function bip(outcome: "accepted" | "dismissed" = "accepted") {
  const ev = { preventDefault: vi.fn(), prompt: vi.fn(async () => undefined), userChoice: Promise.resolve({ outcome }) };
  return ev;
}
function store() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
const envOf = (w: ReturnType<typeof fakeWin>, storage = store(), now = () => 1_000_000_000) => ({ window: w as unknown as Window, storage, now }) satisfies InstallEnv;

describe("install controller", () => {
  it("Android: beforeinstallprompt is captured, default prevented, prompt used once", async () => {
    const w = fakeWin({ ua: ANDROID });
    const changed = vi.fn();
    const c = createInstallController(envOf(w), changed);
    expect(c.mode()).toBe("none");
    const ev = bip();
    w.fire("beforeinstallprompt", ev);
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(c.mode()).toBe("android");
    expect(await c.install()).toBe("accepted");
    expect(ev.prompt).toHaveBeenCalledTimes(1);
    expect(await c.install()).toBe("unavailable");
    expect(c.mode()).toBe("dismissed");
  });

  it("iPhone Safari shows instructions; iPadOS (Mac UA + touch) too", () => {
    expect(createInstallController(envOf(fakeWin({ ua: IPHONE })), () => undefined).mode()).toBe("ios");
    expect(createInstallController(envOf(fakeWin({ ua: "Macintosh", platform: "MacIntel", touch: 5 })), () => undefined).mode()).toBe("ios");
    expect(createInstallController(envOf(fakeWin({ ua: "Macintosh", platform: "MacIntel", touch: 0 })), () => undefined).mode()).toBe("none");
  });

  it("standalone (navigator.standalone or display-mode) shows nothing, even with the Android event", () => {
    expect(createInstallController(envOf(fakeWin({ ua: IPHONE, standalone: true })), () => undefined).mode()).toBe("installed");
    const w = fakeWin({ ua: ANDROID, mq: true });
    const c = createInstallController(envOf(w), () => undefined);
    w.fire("beforeinstallprompt", bip());
    expect(c.mode()).toBe("installed");
  });

  it("dismiss is remembered for 30 days, then it shows again", () => {
    const s = store();
    let now = 1_000_000_000;
    const c = createInstallController(envOf(fakeWin({ ua: IPHONE }), s, () => now), () => undefined);
    c.dismiss();
    expect(s.getItem(DISMISS_KEY)).toBe("1000000000");
    expect(createInstallController(envOf(fakeWin({ ua: IPHONE }), s, () => now + 29 * 86_400_000), () => undefined).mode()).toBe("dismissed");
    now += 31 * 86_400_000;
    expect(createInstallController(envOf(fakeWin({ ua: IPHONE }), s, () => now), () => undefined).mode()).toBe("ios");
  });

  it("appinstalled hides the prompt; storage errors do not throw; destroy removes listeners", () => {
    const w = fakeWin({ ua: ANDROID });
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    const c = createInstallController(envOf(w, broken as never), () => undefined);
    w.fire("beforeinstallprompt", bip());
    expect(c.mode()).toBe("android");
    c.dismiss();
    expect(c.mode()).toBe("dismissed");
    const d = createInstallController(envOf(w), () => undefined);
    w.fire("beforeinstallprompt", bip());
    w.fire("appinstalled");
    expect(d.mode()).toBe("dismissed");
    d.destroy();
    expect(w.count("appinstalled")).toBe(1); // only the first controller is left
  });

  it("'dismissed' outcome from the browser hides the button", async () => {
    const w = fakeWin({ ua: ANDROID });
    const c = createInstallController(envOf(w), () => undefined);
    w.fire("beforeinstallprompt", bip("dismissed"));
    expect(await c.install()).toBe("dismissed");
    expect(c.mode()).toBe("dismissed");
  });
});

describe("mountInstallPrompt DOM", () => {
  let box: HTMLElement;
  beforeEach(() => {
    document.body.replaceChildren();
    box = document.createElement("div");
    document.body.append(box);
  });

  it("iPhone browser: region with Share instructions and a Not now button; dismiss removes it", () => {
    const h = mountInstallPrompt(box, { env: envOf(fakeWin({ ua: IPHONE })) });
    expect(box.querySelector("section")?.getAttribute("aria-labelledby")).toBe("install-prompt-title");
    expect(box.textContent).toContain("Add to Home Screen");
    expect(box.querySelectorAll("button")).toHaveLength(1);
    box.querySelector("button")!.click();
    expect(box.children).toHaveLength(0);
    h.destroy();
  });

  it("iPhone standalone: renders nothing", () => {
    mountInstallPrompt(box, { env: envOf(fakeWin({ ua: IPHONE, standalone: true })) });
    expect(box.children).toHaveLength(0);
  });

  it("Android: button appears when the event arrives and calls prompt() on tap", async () => {
    const w = fakeWin({ ua: ANDROID });
    mountInstallPrompt(box, { env: envOf(w), texts: { install: "Install it" } });
    expect(box.children).toHaveLength(0);
    const ev = bip();
    w.fire("beforeinstallprompt", ev);
    const btn = [...box.querySelectorAll("button")].find((b) => b.textContent === "Install it")!;
    expect(btn.type).toBe("button");
    btn.click();
    await Promise.resolve();
    expect(ev.prompt).toHaveBeenCalled();
  });

  it("uses text content only (no HTML injection through texts)", () => {
    mountInstallPrompt(box, { env: envOf(fakeWin({ ua: IPHONE })), texts: { iosSteps: "<img src=x onerror=alert(1)>" } });
    expect(box.querySelector("img")).toBeNull();
    expect(box.textContent).toContain("<img");
  });

  it("falls back to the document's window and localStorage by default", () => {
    const h = mountInstallPrompt(box);
    expect(h.controller.mode()).toBe("none"); // happy-dom UA is neither iOS nor Chromium-with-event
    h.destroy();
  });
});
