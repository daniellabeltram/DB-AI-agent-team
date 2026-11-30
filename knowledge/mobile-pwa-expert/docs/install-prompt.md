# Custom install prompt (Android) and iOS instructions

Sources (read 2026-11-30): https://web.dev/articles/customize-install · https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable

## web.dev pattern (quoted code, condensed)

```js
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();          // Prevent the mini-infobar from appearing on mobile
  deferredPrompt = e;          // Stash the event so it can be triggered later
  showInstallPromotion();      // Update UI: the user can install the PWA
});
buttonInstall.addEventListener('click', async () => {
  hideInstallPromotion();
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;       // We've used the prompt and can't use it again
});
window.addEventListener('appinstalled', () => { hideInstallPromotion(); deferredPrompt = null; });
```

- "You can only call `prompt()` on the deferred event **once**." If dismissed, wait for `beforeinstallprompt` to fire again.
- Detect standalone with `window.matchMedia('(display-mode: standalone)').matches || navigator.standalone`.
- Listen for **`appinstalled`**: it fires however the app was installed.
- Promote install to people who benefit (repeat users). For us: on the **Deposit received** screen, never on the first visit or mid-form.

## iOS

No `beforeinstallprompt` (MDN). Show dismissible, keyboard-reachable instructions only when on iOS **and not** standalone. Don't ask again for 30 days after dismissal.

Implemented and tested with fake windows in `examples/03-install-prompt.mjs`.
