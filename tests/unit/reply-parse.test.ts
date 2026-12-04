// D-010 Part 1: C-8 parser, link builder and mailto builder. Synthetic data only.
import { describe, expect, it } from "vitest";
import { BOOKING_REF_PATTERN } from "../../src/lib/booking-ref";
import { buildReplyLink } from "../../src/reply/link";
import { buildDraft } from "../../src/reply/mailto";
import { parseReplyHash, REF_PATTERN } from "../../src/reply/parse";

const REF = "PB-20261221-K7Q3";
const frag = (o: Record<string, string>): string => "#" + new URLSearchParams({ v: "1", a: "accept", r: REF, e: "alex@example.com", n: "Alex Example", ...o }).toString();
const bad = (hash: string) => expect(parseReplyHash(hash)).toEqual({ ok: false, reason: "invalid" });

describe("C-8 parser", () => {
  it("REF_PATTERN is the same as BOOKING_REF_PATTERN", () => expect(REF_PATTERN.source).toBe(BOOKING_REF_PATTERN.source));

  it("accepts a link the builder made, round trip", () => {
    const link = buildReplyLink("decline", { ref: REF, email: "alex+photos@Example.com", name: "José-Luis O’Brien" });
    const r = parseReplyHash(link.slice(link.indexOf("#")));
    expect(r).toEqual({ ok: true, reply: { action: "decline", ref: REF, email: "alex+photos@example.com", name: "José-Luis O’Brien" } });
  });
  it("empty fragment is the 'none' state", () => {
    expect(parseReplyHash("")).toEqual({ ok: false, reason: "none" });
    expect(parseReplyHash("#")).toEqual({ ok: false, reason: "none" });
  });
  it("accepts Zoë and Nguyễn", () => {
    for (const n of ["Zoë", "Nguyễn Văn", "José-Luis"]) expect(parseReplyHash(frag({ n })).ok).toBe(true);
  });
  it("rejects unknown, missing and repeated keys, and a long hash", () => {
    bad(frag({ bcc: "x@example.com" }));
    bad(frag({}) + "&a=decline");
    bad("#v=1&a=accept&r=" + REF + "&e=alex%40example.com");
    bad(frag({ n: "A".repeat(600) }));
    bad("v=1");
  });
  it("rejects a wrong version, action or ref (including an impossible date)", () => {
    bad(frag({ v: "2" })); bad(frag({ a: "approve" })); bad(frag({ r: "PB-20261321-K7Q3" })); bad(frag({ r: "PB-20261221-k7q3" }));
  });
  it("rejects header injection and extra recipients in the address", () => {
    for (const e of ["alex@example.com?bcc=evil@example.net", "alex@example.com&cc=x@example.net", "a@example.com,b@example.net", "a@example.com;b@example.net", "alex@example.com%0D%0ABcc: x@example.net", "alex%40example.com@evil.example", "a b@example.com", "alex@[127.0.0.1]", '"a"@example.com', "alex@example", ".a@example.com", "a..b@example.com"]) bad(frag({ e }));
  });
  it("rejects Unicode tricks in the address (checked raw, before any normalization)", () => {
    for (const e of ["аlex@example.com", "alex＠example.com", "alex@exаmple.com", "alex@xn--e1afmkfd.example", "alex@exam​ple.com"]) bad(frag({ e }));
  });
  it("rejects bidi, zero-width, line-break, control and digit characters in the name", () => {
    for (const n of ["Alex‮", "Alex⁦", "Al​ex", "Alex Smith", "Alex\u0085Smith", "Alex\r\nBcc: x", "Alex\tSmith", "Alex  Smith", "Alex2", "a@b", "Alex <b>", "Alex\\x", "http://x", " Alex", "x\u0301\u0302\u0303y", "-Alex", "", "A".repeat(101)]) bad(frag({ n }));
  });
  it("rejects %0D%0A in either field", () => {
    bad("#v=1&a=accept&r=" + REF + "&e=alex%40example.com%0D%0A&n=Alex");
    bad("#v=1&a=accept&r=" + REF + "&e=alex%40example.com&n=Alex%0D%0AX");
  });
  it("refuses our own and the owner's addresses (R1-9), including Gmail aliases", () => {
    for (const e of ["daniellabeltramphotography@gmail.com", "DaniellaBeltramPhotography@Gmail.com", "daniella.beltram.photography+x@gmail.com", "x@photobooking-beltram.netlify.app", "x@sub.netlify.app", "x@netlify.com", "x@stripe.com"]) bad(frag({ e }));
    expect(parseReplyHash(frag({ e: "someone@gmail.com" })).ok).toBe(true);
  });
});

describe("mailto builder", () => {
  it("has only subject and body, both encoded, CRLF, and CRLF/CC injection stays inert", () => {
    const d = buildDraft({ action: "accept", ref: REF, email: "alex+photos@example.com", name: "Alex Example" }, "paid");
    expect(d.href.startsWith("mailto:alex+photos@example.com?subject=")).toBe(true);
    expect([...new URL(d.href).searchParams.keys()]).toEqual(["subject", "body"]);
    expect(d.href).toContain("%0D%0A");
    expect(d.href.length).toBeLessThanOrEqual(2000);
    expect(d.href).not.toMatch(/https?:/);
  });
  it("throws on an unvalidated address or name", () => {
    expect(() => buildDraft({ action: "accept", ref: REF, email: "a@example.com?bcc=x@example.net" }, "paid")).toThrow();
    expect(() => buildDraft({ action: "accept", ref: REF, email: "a@example.com", name: "Al‮x" }, "paid")).toThrow();
  });
  it("builds an addressless draft", () => {
    expect(buildDraft({ action: "decline", ref: REF }, "quote").href.startsWith("mailto:?subject=")).toBe(true);
  });
});
