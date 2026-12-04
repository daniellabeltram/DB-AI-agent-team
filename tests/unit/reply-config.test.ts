import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL } from "../../src/reply/copy";
import { OWN_ADDRESSES } from "../../src/reply/config";

describe("reply page config (security review N-4)", () => {
  it("protects the business address the drafts sign off with", () => {
    expect(OWN_ADDRESSES.map((a) => a.toLowerCase())).toContain(CONTACT_EMAIL.toLowerCase());
  });
});
