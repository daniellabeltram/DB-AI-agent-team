// What the router hands to each page.
import type { Shell } from "../components/layout";

export interface PageContext {
  shell: Shell;
  path: string;
  query: URLSearchParams;
  /** Client-side navigation. Falls back to a full page load for paths the router doesn't own. */
  navigate(path: string, opts?: { replace?: boolean }): void;
  /** True when this is the first render after a full page load (focus is not moved then). */
  initial: boolean;
}

export interface PageHandle {
  cleanup?(): void;
  /** Called for Back and Forward within the same path. Return true when handled. */
  onPopState?(state: unknown): boolean;
}

export type PageRender = (ctx: PageContext) => PageHandle | void;
