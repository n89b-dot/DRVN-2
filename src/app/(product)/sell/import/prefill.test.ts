import { describe, expect, it } from "vitest";

import { opensPaste, prefillUrl, refusedUrl } from "./prefill";

describe("Import's ?url= only fills the field, with an address the import would accept (Tuner 6.3b)", () => {
  it("takes an http or https address", () => {
    expect(prefillUrl("https://www.facebook.com/marketplace/item/123456789/")).toBe(
      "https://www.facebook.com/marketplace/item/123456789/",
    );
    expect(prefillUrl("  http://forum.example.com/t/apr-intake  ")).toBe("http://forum.example.com/t/apr-intake");
  });

  it("knows when what was typed was not a link, so the page can say so", () => {
    expect(refusedUrl("not a URL")).toBe(true);
    expect(refusedUrl("example.com/part")).toBe(true);
    expect(refusedUrl("https://www.facebook.com/marketplace/item/123456789/")).toBe(false);
    expect(refusedUrl("   ")).toBe(false);
    expect(refusedUrl(undefined)).toBe(false);
  });

  it("leaves the field empty for anything else", () => {
    expect(prefillUrl(undefined)).toBeNull();
    expect(prefillUrl(["https://a.example.com", "https://b.example.com"])).toBeNull();
    expect(prefillUrl("")).toBeNull();
    expect(prefillUrl("javascript:alert(1)")).toBeNull();
    expect(prefillUrl("ftp://files.example.com/part.txt")).toBeNull();
    expect(prefillUrl("example.com/part")).toBeNull();
    expect(prefillUrl("https://localhost/part")).toBeNull();
    expect(prefillUrl("https://user:secret@example.com/part")).toBeNull();
  });

  it("refuses an address longer than the import accepts", () => {
    const long = `https://example.com/${"a".repeat(2048)}`;
    expect(prefillUrl(long)).toBeNull();
  });

  it("opens the paste form only for paste=1", () => {
    expect(opensPaste("1")).toBe(true);
    expect(opensPaste(undefined)).toBe(false);
    expect(opensPaste("yes")).toBe(false);
  });
});
