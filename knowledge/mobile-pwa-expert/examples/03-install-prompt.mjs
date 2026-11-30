// Worked example 3: install UI on Android (beforeinstallprompt) vs iPhone (Share → Add to Home Screen),
// following web.dev "customize install" and MDN. Runs in Node with fake window objects.
// Run: node knowledge/mobile-pwa-expert/examples/03-install-prompt.mjs
import assert from "node:assert/strict";

export function createInstallUi(win, { show, hide }) {
  let deferred = null;
  const standalone = () => win.matchMedia("(display-mode: standalone)").matches || win.navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/.test(win.navigator.userAgent);

  win.addEventListener("beforeinstallprompt", (e) => {   // Chromium only; never fires on iOS
    e.preventDefault();                                   // stop the mini-infobar
    deferred = e;                                         // keep it for our own button
  });
  win.addEventListener("appinstalled", () => { deferred = null; hide(); });

  return {
    // Call on the confirmation screen only (not on first visit, not mid-form).
    offer() {
      if (standalone()) return "already-installed";
      if (deferred) { show("android-button"); return "android"; }
      if (isIOS()) { show("ios-instructions"); return "ios"; }  // "Tap Share, then Add to Home Screen"
      return "none";
    },
    async onInstallClick() {
      if (!deferred) return "unavailable";
      hide();
      deferred.prompt();                                   // can only be called once per event
      const { outcome } = await deferred.userChoice;
      deferred = null;
      return outcome;
    },
  };
}

function fakeWindow({ ua, standalone = false }) {
  const handlers = {};
  return {
    navigator: { userAgent: ua, standalone },
    matchMedia: () => ({ matches: standalone }),
    addEventListener: (t, f) => { handlers[t] = f; },
    fire: (t, e) => handlers[t]?.(e),
  };
}
const shown = [];
const ui = (w) => createInstallUi(w, { show: (x) => shown.push(x), hide: () => shown.push("hide") });

// Android Chrome: event arrives, we show our button, user accepts.
const android = fakeWindow({ ua: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131" });
const a = ui(android);
let prompted = 0, prevented = false;
android.fire("beforeinstallprompt", { preventDefault: () => (prevented = true), prompt: () => prompted++, userChoice: Promise.resolve({ outcome: "accepted" }) });
assert.equal(prevented, true);
assert.equal(a.offer(), "android");
assert.equal(await a.onInstallClick(), "accepted");
assert.equal(prompted, 1);
assert.equal(await a.onInstallClick(), "unavailable", "prompt() can't be reused");

// iPhone Safari: no beforeinstallprompt → show instructions.
assert.equal(ui(fakeWindow({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" })).offer(), "ios");
// Already installed (standalone): show nothing.
assert.equal(ui(fakeWindow({ ua: "iPhone", standalone: true })).offer(), "already-installed");
console.log("UI shown:", shown.join(", "));
console.log("Install flows verified for Android, iPhone and standalone.");
