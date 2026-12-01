// Proposal review (docs/04 §4 and §7): summary, server-computed banners, file list, the unified diff as
// escaped text, then Approve (step-up password + a confirm dialog) or Reject. Approve commits to main and
// deploys the live site (D-004), so the dialog says exactly that.
import type { ProposalBanner, ProposalView } from "../lib/contracts";
import { ApiError, approveProposal, getProposal, rejectProposal } from "./api";
import { formatBytes, h, uid } from "./dom";
import type { ConsoleContext, View, ViewRender } from "./main";

export const BANNER_LABELS: Readonly<Record<ProposalBanner, string>> = {
  booking_payment_flow: "Booking or payment flow",
  agent_team: "Agent team instructions",
  console_surface: "Loads on the console page",
  server_runtime: "Runs on the server, next to secrets",
};

const STATUS: Readonly<Record<string, string>> = {
  pending: "Waiting for your review.",
  approved: "Approved and committed.",
  rejected: "Rejected.",
  stale: "Out of date: main changed under these files. Run the job again.",
  failed: "Can't be committed (it breaks the file rules).",
};

/** Above this many lines the diff is shown as one text block instead of one element per line. */
const MAX_STYLED_DIFF_LINES = 20_000;

export function diffNode(diff: string): HTMLElement {
  const code = h("code");
  const lines = diff.split("\n");
  if (lines.length > MAX_STYLED_DIFF_LINES) code.textContent = diff;
  else {
    for (const line of lines) {
      const kind = line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git") ? "meta"
        : line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "ctx";
      code.append(h("span", { class: `console-diff__line console-diff__line--${kind}`, text: `${line}\n` }));
    }
  }
  return h("pre", { class: "console-diff", attrs: { tabindex: "0", "aria-label": "Diff" } }, code);
}

export const renderProposal: ViewRender = (ctx: ConsoleContext, view: View) => {
  if (view.name !== "proposal") return;
  const id = view.id;
  let alive = true;
  const back = h("button", { class: "btn btn--secondary", text: "All agents", attrs: { type: "button" }, on: { click: () => ctx.go({ name: "agents" }) } });
  const heading = h("h2", { text: "Proposal", attrs: { tabindex: "-1" } });
  const body = h("div", { class: "stack" }, h("p", { attrs: { role: "status" }, text: "Loading the proposal…" }));
  ctx.view.append(back, heading, body);

  const load = async () => {
    try {
      const p = await getProposal(id);
      if (alive) show(p);
    } catch (err) {
      if (!alive || (err instanceof ApiError && err.status === 401)) return;
      body.replaceChildren(h("p", { class: "banner banner--error", attrs: { role: "alert" }, text: err instanceof ApiError ? err.message : "The proposal couldn't be loaded." }));
    }
  };

  const show = (p: ProposalView) => {
    const agent = ctx.agents.find((a) => a.name === p.agent);
    heading.textContent = `Proposal from ${agent?.persona ?? p.agent}`;
    const items: (HTMLElement | null)[] = [];
    items.push(h("p", { class: "console-status", attrs: { role: "status" }, text: STATUS[p.status] ?? p.status }));
    if (p.commitSha) {
      const link = h("a", { text: `Commit ${p.commitSha.slice(0, 7)} on GitHub`, attrs: { rel: "noopener noreferrer", target: "_blank" } });
      if (p.commitUrl?.startsWith("https://github.com/")) link.href = p.commitUrl;
      items.push(h("p", {}, link, " · Netlify deploys it automatically."));
    }
    if (p.staleFiles?.length) items.push(h("p", { class: "text-secondary", text: `Changed on main since: ${p.staleFiles.join(", ")}` }));
    if (p.bannerText) {
      items.push(h("div", { class: "banner banner--error", attrs: { role: "note" } },
        h("p", { class: "banner__title", text: p.banners.map((b) => BANNER_LABELS[b] ?? b).join(" · ") || "Check carefully" }),
        h("p", { text: p.bannerText })));
    }
    items.push(h("h3", { text: "Summary" }), h("p", { class: "console-summary", text: p.summary }));
    const files = h("ul", { class: "console-files" });
    for (const f of p.files) {
      files.append(h("li", {}, h("code", { text: f.path }), ` ${f.action}${f.action === "delete" ? "" : `, ${formatBytes(f.bytes)}`}`));
    }
    items.push(h("h3", { text: `Files (${p.files.length})` }), files);
    items.push(h("p", { class: "text-footnote text-secondary", text: `Based on main at ${p.baseCommitSha.slice(0, 7)}. Created ${new Date(p.createdAt).toLocaleString()}.` }));
    items.push(h("h3", { text: "Changes" }), diffNode(p.diff));
    if (p.status === "pending") items.push(decision(p));
    body.replaceChildren(...items.filter((x): x is HTMLElement => x !== null));
  };

  const decision = (p: ProposalView): HTMLElement => {
    const pwId = uid("approve-password");
    const reasonId = uid("reject-reason");
    const errId = uid("approve-error");
    const password = h("input", { class: "input", attrs: { id: pwId, type: "password", autocomplete: "current-password", "aria-describedby": errId } });
    const approve = h("button", { class: "btn btn--primary", text: "Approve and deploy", attrs: { type: "button" } });
    const reason = h("textarea", { class: "input", attrs: { id: reasonId, rows: "2", maxlength: "500" } });
    const reject = h("button", { class: "btn btn--secondary", text: "Reject", attrs: { type: "button" } });
    const error = h("div", { class: "inline-error", attrs: { id: errId, role: "alert" } });
    error.hidden = true;
    const n = p.files.length;
    const confirmText = `This will commit ${n} file${n === 1 ? "" : "s"} to main and redeploy the live site.`;
    const dialogTitleId = uid("confirm-title");
    const confirmBtn = h("button", { class: "btn btn--primary", text: "Commit and deploy", attrs: { type: "button" } });
    const cancelBtn = h("button", { class: "btn btn--secondary", text: "Cancel", attrs: { type: "button" } });
    const dialog = h("dialog", { class: "sheet console-dialog", attrs: { "aria-labelledby": dialogTitleId } },
      h("h3", { class: "sheet__title", attrs: { id: dialogTitleId }, text: "Approve this proposal?" }),
      h("p", { text: confirmText }),
      h("div", { class: "row" }, confirmBtn, cancelBtn));

    const showError = (msg: string, details: string[] = []) => {
      error.replaceChildren(h("p", { text: msg }), ...(details.length ? [h("ul", {}, ...details.map((d) => h("li", { text: d })))] : []));
      error.hidden = false;
    };
    let busy = false;
    const setBusy = (b: boolean) => {
      busy = b;
      for (const btn of [approve, reject, confirmBtn]) b ? btn.setAttribute("aria-disabled", "true") : btn.removeAttribute("aria-disabled");
    };

    approve.addEventListener("click", () => {
      if (busy) return;
      if (!password.value) {
        showError("Enter your console password to approve.");
        password.focus();
        return;
      }
      error.hidden = true;
      dialog.showModal();
      cancelBtn.focus();
    });
    cancelBtn.addEventListener("click", () => {
      dialog.close();
      approve.focus();
    });
    confirmBtn.addEventListener("click", async () => {
      if (busy) return;
      setBusy(true);
      try {
        const r = await approveProposal(p.id, password.value);
        dialog.close();
        password.value = "";
        ctx.announce(`Approved. Commit ${r.commitSha.slice(0, 7)}. Netlify is deploying.`);
        await load();
        heading.focus();
      } catch (err) {
        dialog.close();
        password.value = "";
        if (err instanceof ApiError && err.code === "stale") {
          showError("Main changed under these files, so nothing was committed. Run the job again.", err.details);
          await load();
        } else if (err instanceof ApiError && err.status === 422) {
          showError(err.message, err.details);
          await load();
        } else if (err instanceof ApiError && err.code === "login_failed") {
          showError("That password didn't work. Nothing was committed.");
          password.focus();
        } else {
          showError(err instanceof ApiError ? err.message : "Approve failed. Nothing was committed.");
        }
      } finally {
        setBusy(false);
      }
    });
    reject.addEventListener("click", async () => {
      if (busy) return;
      setBusy(true);
      try {
        await rejectProposal(p.id, reason.value.trim());
        ctx.announce("Proposal rejected.");
        await load();
        heading.focus();
      } catch (err) {
        showError(err instanceof ApiError ? err.message : "Reject failed. Please try again.");
      } finally {
        setBusy(false);
      }
    });

    return h("section", { class: "card stack console-decision", attrs: { "aria-label": "Your decision" } },
      h("h3", { text: "Your decision" }),
      h("div", { class: "field" },
        h("label", { class: "field__label", text: "Console password (needed to approve)", attrs: { for: pwId } }),
        password),
      h("div", { class: "row" }, approve),
      h("div", { class: "field" },
        h("label", { class: "field__label", attrs: { for: reasonId } }, "Reason for rejecting ", h("span", { class: "field__optional", text: "(optional)" })),
        reason),
      h("div", { class: "row" }, reject),
      error, dialog);
  };

  void load();
  return () => {
    alive = false;
  };
};
