// Lazy loader for the Agent Console. The console code is its own chunk: public visitors never download it,
// and index.html never references it. The console renders itself into the page root.
import { clear, h } from "../components/dom";
import { pageTitle, UI } from "../components/ui-text";
import { rememberOwnerDevice } from "../components/owner-device";

export async function renderConsole(root: HTMLElement): Promise<void> {
  document.title = pageTitle("Agent Console");
  // This device has opened the console: show the "Agents" tab here from now on (owner request).
  rememberOwnerDevice();
  if (!document.querySelector('meta[name="robots"]')) {
    document.head.appendChild(h("meta", { name: "robots", content: "noindex" }));
  }
  clear(root);
  root.appendChild(h("p", { class: "page", role: "status" }, UI.consoleLoading));
  try {
    const { mountConsole } = await import("../console/main");
    clear(root);
    mountConsole(root);
  } catch {
    clear(root);
    root.appendChild(h("p", { class: "page", role: "alert" }, UI.consoleFailed));
  }
}
