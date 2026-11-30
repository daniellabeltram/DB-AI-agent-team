// Tiny DOM helpers. Text always goes in through textContent or text nodes, never innerHTML.

export type Handler = (e: Event) => void;
export type AttrValue = string | number | boolean | undefined | null | Handler;
export type Attrs = Record<string, AttrValue>;
export type Child = Node | string | number | null | undefined | false;

/** Create an element. `on<event>` attributes take a handler. `false`, null and undefined attributes are skipped. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (typeof value === "function") {
      node.addEventListener(key.slice(2), value);
    } else if (value === true) {
      node.setAttribute(key, "");
    } else {
      node.setAttribute(key, String(value));
    }
  }
  append(node, ...children);
  return node;
}

export function append(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
  }
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

let counter = 0;
/** A unique id for aria-describedby and label wiring. */
export function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

/** A polite live region that screen readers hear but sighted users do not see. */
export function liveRegion(): HTMLElement {
  return h("div", { class: "visually-hidden", role: "status", "aria-live": "polite" });
}

/** Set a live region's text. Clearing first makes a repeated sentence announce again. */
export function announce(region: HTMLElement, message: string): void {
  region.textContent = "";
  region.textContent = message;
}

export function focusSoon(node: HTMLElement | null | undefined): void {
  if (!node) return;
  node.focus({ preventScroll: false });
}
