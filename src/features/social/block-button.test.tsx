import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./block-actions", () => ({
  blockMember: vi.fn(async () => ({})),
  unblockMember: vi.fn(async () => ({})),
}));

import { BlockButton } from "./block-button";

/** Block is small grey words, but still the touch floor's 40px to press. */
describe("Block's trigger", () => {
  it("has the 40px press area", () => {
    const html = renderToStaticMarkup(<BlockButton memberId="m1" memberName="Sam" />);
    expect(html).toMatch(/>Block</);
    expect(html).toMatch(/class="[^"]*\bjumplink--press\b[^"]*"[^>]*>Block</);
  });
});
