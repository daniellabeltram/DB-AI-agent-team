// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountShell } from "../../src/components/layout";
import { isOwnerDevice, OWNER_DEVICE_KEY, rememberOwnerDevice } from "../../src/components/owner-device";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const agentsLinks = (app: HTMLElement) => [...app.querySelectorAll<HTMLAnchorElement>('a[href="/console"]')];

describe("Agents tab (owner device only)", () => {
  it("is absent for a client device", () => {
    const app = document.createElement("div");
    mountShell(app);
    expect(isOwnerDevice()).toBe(false);
    expect(agentsLinks(app)).toHaveLength(0);
  });
  it("shows in the header and the tab bar after the console was opened, as a full page load", () => {
    rememberOwnerDevice();
    expect(localStorage.getItem(OWNER_DEVICE_KEY)).toBe("1");
    const app = document.createElement("div");
    mountShell(app);
    const links = agentsLinks(app);
    expect(links).toHaveLength(2);
    for (const a of links) {
      expect(a.textContent).toBe("Agents");
      expect(a.hasAttribute("data-link")).toBe(false);
    }
  });
  it("ignores other values and survives storage that throws", () => {
    localStorage.setItem(OWNER_DEVICE_KEY, "true");
    expect(isOwnerDevice()).toBe(false);
    localStorage.clear();
    const blocked = () => { throw new Error("blocked"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, clear: () => {} });
    expect(() => rememberOwnerDevice()).not.toThrow();
    expect(isOwnerDevice()).toBe(false);
  });
});
