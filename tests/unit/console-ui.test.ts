// @vitest-environment happy-dom
// Agent Console UI (src/console/**): Markdown sanitizing, the SSE reader, chat history rules, and the login,
// agents, chat, job and proposal views against a mocked fetch. Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSseParser } from "../../src/console/sse";
import { markdownToHtml, renderMarkdown, safeHref } from "../../src/console/markdown";
import { requestMessages } from "../../src/console/view-chat";
import { BANNER_LABELS, diffNode } from "../../src/console/view-proposal";
import { LOGIN_TEXT } from "../../src/console/view-login";
import { mountConsole, queryForView, viewFromQuery } from "../../src/console/main";

const holder = () => {
  const d = document.createElement("div");
  return d;
};

describe("renderMarkdown (untrusted model output)", () => {
  it("removes scripts, event handlers, iframes and javascript: links, and keeps safe Markdown", () => {
    // A leading line first: happy-dom's parser makes DOMPurify unwrap the very first element (browsers don't).
    const md = [
      "Intro.", "",
      "# Title", "Some **bold** and *em* and `<b>code</b>`.",
      "<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<iframe src=//evil.example></iframe>",
      "[ok](https://example.com/a?b=1&c=2) [bad](javascript:alert(1)) [data](data:text/html,hi)",
      "- one", "- two", "", "```", "<svg onload=alert(1)>", "```",
    ].join("\n");
    const el = holder();
    el.append(renderMarkdown(md));
    expect(el.querySelector("script, img, iframe, svg")).toBeNull();
    for (const node of el.querySelectorAll("*")) {
      for (const attr of node.getAttributeNames()) expect(attr).not.toMatch(/^on/);
    }
    expect([...el.querySelectorAll("a")].map((a) => a.getAttribute("href"))).not.toContainEqual(expect.stringMatching(/^javascript:/));
    expect(el.querySelector("h3")!.textContent).toBe("Title");
    expect(el.querySelector("strong")!.textContent).toBe("bold");
    expect(el.querySelector("code")!.textContent).toBe("<b>code</b>");
    expect(el.querySelectorAll("li")).toHaveLength(2);
    expect(el.querySelector("pre code")!.textContent).toBe("<svg onload=alert(1)>");
    const links = [...el.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBe("https://example.com/a?b=1&c=2");
    expect(links[0]!.getAttribute("rel")).toBe("noopener noreferrer");
    expect(el.textContent).toContain("<script>alert(1)</script>");
  });

  it("escapes HTML before converting, and only allows http(s) and mailto links", () => {
    expect(markdownToHtml("<b>x</b>")).toBe("<p>&lt;b&gt;x&lt;/b&gt;</p>");
    expect(safeHref("mailto:test@example.com")).toBe("mailto:test@example.com");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("/relative")).toBeNull();
  });
});

describe("SSE parser", () => {
  it("reassembles frames split across chunks and ignores comments and broken frames", () => {
    const got: Array<{ event: string; data: unknown }> = [];
    const feed = createSseParser((f) => got.push(f));
    const raw = 'event: text\ndata: "Hel"\n\n: ping\n\nevent: text\ndata: "lo"\n\nevent: text\ndata: {broken\n\nevent: done\ndata: {"stopReason":"end_turn"}\n\n';
    for (let i = 0; i < raw.length; i += 7) feed(raw.slice(i, i + 7));
    feed("", true);
    expect(got).toEqual([
      { event: "text", data: "Hel" },
      { event: "text", data: "lo" },
      { event: "done", data: { stopReason: "end_turn" } },
    ]);
  });
});

describe("chat history rules", () => {
  it("sends at most 20 messages, starting with the user, with no two turns from the same side", () => {
    expect(requestMessages([{ role: "assistant", content: "a" }, { role: "user", content: "b" }, { role: "user", content: "c" }]))
      .toEqual([{ role: "user", content: "b\n\nc" }]);
    const long = Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content: `m${i}` }));
    const out = requestMessages(long);
    expect(out.length).toBeLessThanOrEqual(20);
    expect(out[0]!.role).toBe("user");
  });

  it("views round-trip through the query string, and odd values fall back to the agent list", () => {
    for (const v of [{ name: "agents" }, { name: "chat", agent: "qa-engineer" }, { name: "job", jobId: "j-abc" }, { name: "proposal", id: "p-abc" }] as const) {
      expect(viewFromQuery(queryForView(v))).toEqual(v);
    }
    expect(viewFromQuery("?agent=../x")).toEqual({ name: "agents" });
    expect(viewFromQuery("?proposal=<script>")).toEqual({ name: "agents" });
  });
});

describe("diffNode", () => {
  it("renders the diff as text only, one line per element", () => {
    const pre = diffNode("diff --git a/x b/x\n@@ -1 +1 @@\n-<img src=x onerror=alert(1)>\n+ok\n");
    expect(pre.querySelector("img")).toBeNull();
    expect(pre.textContent).toContain("-<img src=x onerror=alert(1)>");
    expect(pre.querySelectorAll(".console-diff__line--del")).toHaveLength(1);
    expect(pre.querySelectorAll(".console-diff__line--add")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- views with a mocked fetch

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const sse = (frames: string) => new Response(new ReadableStream({
  start(c) {
    c.enqueue(new TextEncoder().encode(frames));
    c.close();
  },
}), { status: 200, headers: { "content-type": "text/event-stream" } });

const AGENTS = {
  agents: [
    { name: "qa-engineer", persona: "Tess", model: "claude-sonnet-5-5", personality: "You are **Tess**. <img src=x onerror=alert(1)>" },
  ],
  budget: { day: "2026-12-01", used: 1200, limit: 500000 },
};

let calls: Array<{ url: string; init: RequestInit }> = [];
function mockFetch(handler: Handler) {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return handler(url, init);
  }));
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

let root: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = "";
  root = document.createElement("div");
  document.body.append(root);
  sessionStorage.clear();
  history.replaceState(null, "", "/console");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("login view (Wren C)", () => {
  it("shows an accessible password form when signed out; a failure clears the field with the generic message", async () => {
    mockFetch((url) => (url.endsWith("/login") ? json(401, { error: { code: "login_failed", message: "server text" } }) : json(401, { error: { code: "unauthorized", message: "x" } })));
    mountConsole(root);
    await flush();
    expect(root.querySelector("h1")!.textContent).toBe("Agent Console");
    const input = root.querySelector<HTMLInputElement>("input[type=password]")!;
    expect(input.getAttribute("autocomplete")).toBe("current-password");
    expect(root.querySelector(`label[for="${input.id}"]`)!.textContent).toBe("Password");
    const toggle = root.querySelector<HTMLButtonElement>("button[aria-pressed]")!;
    toggle.click();
    expect(input.type).toBe("text");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    toggle.click();
    input.value = "wrong synthetic password";
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    const err = root.querySelector('[role="alert"]')!;
    expect(err.textContent).toBe(LOGIN_TEXT.failed);
    expect(input.value).toBe("");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(err.id);
    expect(root.textContent).not.toContain("server text");
  });

  it("429 → 'Too many tries' and Sign in is aria-disabled", async () => {
    mockFetch((url) => (url.endsWith("/login") ? new Response("rate limited", { status: 429 }) : json(401, {})));
    mountConsole(root);
    await flush();
    root.querySelector<HTMLInputElement>("input[type=password]")!.value = "x";
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(root.querySelector('[role="alert"]')!.textContent).toBe(LOGIN_TEXT.tooMany);
    expect(root.querySelector('button[type="submit"]')!.getAttribute("aria-disabled")).toBe("true");
  });

  it("success → keeps the CSRF token for later POSTs and shows the agents with sanitized personality", async () => {
    let signed = false;
    mockFetch((url, init) => {
      if (url.endsWith("/login")) {
        signed = true;
        expect(JSON.parse(init.body as string)).toEqual({ password: "synthetic owner passphrase 42" });
        return json(200, { csrfToken: "csrf-token-from-login", expiresAt: "2026-12-01T23:00:00Z", idleTimeoutSeconds: 1800 });
      }
      if (url.endsWith("/logout")) return new Response(null, { status: 204 });
      return signed ? json(200, AGENTS) : json(401, {});
    });
    mountConsole(root);
    await flush();
    root.querySelector<HTMLInputElement>("input[type=password]")!.value = "synthetic owner passphrase 42";
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(document.activeElement?.tagName).toBe("H1");
    expect(root.textContent).toContain("Tess · qa-engineer");
    expect(root.textContent).toContain("Sonnet 5.5");
    expect(root.textContent).toContain("1,200 of 500,000 tokens");
    expect(root.querySelector(".console-agent img")).toBeNull();
    const signOut = [...root.querySelectorAll("button")].find((b) => b.textContent === "Sign out")!;
    signOut.click();
    await flush();
    const logoutCall = calls.find((c) => c.url.endsWith("/logout"))!;
    expect((logoutCall.init.headers as Record<string, string>)["x-csrf-token"]).toBe("csrf-token-from-login");
    expect(root.querySelector("input[type=password]")).not.toBeNull();
  });
});

describe("chat view", () => {
  it("streams a reply, renders it as sanitized Markdown, and keeps the history in sessionStorage", async () => {
    history.replaceState(null, "", "/console?agent=qa-engineer");
    // happy-dom (http) won't store a __Host- cookie, so stub what the browser would return after a reload.
    const cookieSpy = vi.spyOn(document, "cookie", "get").mockReturnValue("other=1; __Host-csrf=csrf-from-cookie");
    mockFetch((url, init) => {
      if (url.endsWith("/chat")) {
        expect(JSON.parse(init.body as string)).toEqual({ agent: "qa-engineer", messages: [{ role: "user", content: "Hi Tess" }] });
        return sse('event: text\ndata: "**Hello** <script>x</script>"\n\nevent: done\ndata: {"stopReason":"end_turn"}\n\n');
      }
      return json(200, AGENTS);
    });
    mountConsole(root);
    await flush();
    expect(root.querySelector("h2")!.textContent).toBe("Chat with Tess (qa-engineer)");
    const log = root.querySelector('[role="log"]')!;
    root.querySelector("textarea")!.value = "Hi Tess";
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(log.querySelector(".console-msg--assistant strong")!.textContent).toBe("Hello");
    expect(log.querySelector("script")).toBeNull();
    expect(log.getAttribute("aria-busy")).toBe("false");
    const chatCall = calls.find((c) => c.url.endsWith("/chat"))!;
    expect((chatCall.init.headers as Record<string, string>)["x-csrf-token"]).toBe("csrf-from-cookie");
    expect(JSON.parse(sessionStorage.getItem("console-chat:qa-engineer")!)).toHaveLength(2);
    cookieSpy.mockRestore();
  });

  it("a refusal discards the partial text, says so, and puts the message back for another try", async () => {
    history.replaceState(null, "", "/console?agent=qa-engineer");
    mockFetch((url) => (url.endsWith("/chat") ? sse('event: text\ndata: "partial"\n\nevent: done\ndata: {"stopReason":"refusal"}\n\n') : json(200, AGENTS)));
    mountConsole(root);
    await flush();
    root.querySelector("textarea")!.value = "Something";
    root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    const bubble = root.querySelector(".console-msg--assistant")!;
    expect(bubble.textContent).toContain("declined");
    expect(bubble.textContent).not.toContain("partial");
    expect(root.querySelector("textarea")!.value).toBe("Something");
    expect(JSON.parse(sessionStorage.getItem("console-chat:qa-engineer") ?? "[]")).toEqual([]);
  });
});

describe("proposal banner labels", () => {
  it("has a distinct label for every banner code, including console_surface (M-1)", () => {
    expect(Object.keys(BANNER_LABELS).sort()).toEqual(["agent_team", "booking_payment_flow", "console_surface", "server_runtime"]);
    expect(BANNER_LABELS.console_surface).toBe("Loads on the console page");
    expect(new Set(Object.values(BANNER_LABELS)).size).toBe(4);
  });
});

describe("job and proposal views", () => {
  it("polls a job until it finishes, then offers the proposal", async () => {
    history.replaceState(null, "", "/console?job=j-AAAAAAAAAAAAAAAAAAAAAA");
    let polls = 0;
    mockFetch((url) => {
      if (url.includes("/jobs/")) {
        polls++;
        return json(200, polls === 1
          ? { jobId: "j-AAAAAAAAAAAAAAAAAAAAAA", agent: "qa-engineer", status: "running", createdAt: "x", updatedAt: "x", lastSeq: 0, events: [{ seq: 0, t: "2026-12-01T15:00:00Z", type: "info", text: "Started" }] }
          : { jobId: "j-AAAAAAAAAAAAAAAAAAAAAA", agent: "qa-engineer", status: "done", createdAt: "x", updatedAt: "x", lastSeq: 1, proposalId: "p-AAAAAAAAAAAAAAAAAAAAAA", events: [{ seq: 1, t: "2026-12-01T15:00:05Z", type: "text", text: "Done **now**" }] });
      }
      return json(200, AGENTS);
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mountConsole(root);
    await vi.advanceTimersByTimeAsync(10);
    expect(root.textContent).toContain("Working");
    expect(calls.filter((c) => c.url.includes("/jobs/"))[0]!.url).toContain("after=-1");
    await vi.advanceTimersByTimeAsync(2600);
    expect(calls.filter((c) => c.url.includes("/jobs/"))[1]!.url).toContain("after=0");
    expect(root.textContent).toContain("Finished");
    expect(root.querySelector(".console-event--text strong")!.textContent).toBe("now");
    expect([...root.querySelectorAll("button")].some((b) => b.textContent === "Review the proposal")).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(polls).toBe(2);
  });

  it("shows the banner and diff as text; Approve needs the password and a confirm before it posts", async () => {
    history.replaceState(null, "", "/console?proposal=p-AAAAAAAAAAAAAAAAAAAAAA");
    const proposal = {
      id: "p-AAAAAAAAAAAAAAAAAAAAAA", agent: "qa-engineer", summary: "Tighten <b>tests</b>", status: "pending", baseCommitSha: "a".repeat(40),
      createdAt: "2026-12-01T15:00:00Z", files: [{ path: "src/components/sheet.ts", action: "update", bytes: 120 }],
      diff: "diff --git a/src/components/sheet.ts b/src/components/sheet.ts\n-<img src=x onerror=alert(1)>\n", banners: ["console_surface"],
      bannerText: "Loads on sensitive pages too: this code or style also runs on the console and on the sign-in pages, where you and your clients type passwords.",
    };
    let approved = false;
    mockFetch((url, init) => {
      if (url.endsWith("/approve")) {
        approved = true;
        expect(JSON.parse(init.body as string)).toEqual({ password: "synthetic owner passphrase 42" });
        return json(200, { status: "approved", commitSha: "1".repeat(40), commitUrl: `https://github.com/example-owner/example-repo/commit/${"1".repeat(40)}` });
      }
      if (url.includes("/proposals/")) return json(200, approved ? { ...proposal, status: "approved", commitSha: "1".repeat(40), commitUrl: `https://github.com/example-owner/example-repo/commit/${"1".repeat(40)}` } : proposal);
      return json(200, AGENTS);
    });
    mountConsole(root);
    await flush();
    expect(root.querySelector('[role="note"] .banner__title')!.textContent).toBe("Loads on the console page");
    expect(root.querySelector('[role="note"]')!.textContent).toContain("where you and your clients type passwords");
    expect(root.querySelector(".console-summary")!.textContent).toBe("Tighten <b>tests</b>");
    expect(root.querySelector("img, b")).toBeNull();
    const approve = [...root.querySelectorAll("button")].find((b) => b.textContent === "Approve and deploy")!;
    approve.click();
    expect(calls.some((c) => c.url.endsWith("/approve"))).toBe(false);
    expect(root.querySelector(".console-decision [role=alert]")!.textContent).toMatch(/password/);
    root.querySelector<HTMLInputElement>(".console-decision input[type=password]")!.value = "synthetic owner passphrase 42";
    approve.click();
    const dialog = root.querySelector("dialog")!;
    expect(dialog.textContent).toContain("This will commit 1 file to main and redeploy the live site.");
    expect(calls.some((c) => c.url.endsWith("/approve"))).toBe(false);
    [...dialog.querySelectorAll("button")].find((b) => b.textContent === "Commit and deploy")!.click();
    await flush();
    expect(approved).toBe(true);
    expect(root.textContent).toContain("Approved and committed.");
    expect(root.querySelector<HTMLAnchorElement>("a[target=_blank]")!.href).toMatch(/^https:\/\/github\.com\/example-owner\/example-repo\/commit\//);
  });
});
