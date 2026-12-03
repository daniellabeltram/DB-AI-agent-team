// The "Agents" tab (link to the Agent Console) shows only on a device where the owner has opened /console before.
// Owner request 2026-12-03. Clients never see it: the flag is set only by the console loader, on that device.
// A stranger who sets the flag by hand gets a link to the console's password screen, which they could type anyway.
// Every storage access is in try/catch; without storage the tab simply never shows.

export const OWNER_DEVICE_KEY = "pb-console-link";

export function isOwnerDevice(): boolean {
  try {
    return globalThis.localStorage?.getItem(OWNER_DEVICE_KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberOwnerDevice(): void {
  try {
    globalThis.localStorage?.setItem(OWNER_DEVICE_KEY, "1");
  } catch {
    // Private mode or blocked storage: the tab just won't appear on this device.
  }
}
