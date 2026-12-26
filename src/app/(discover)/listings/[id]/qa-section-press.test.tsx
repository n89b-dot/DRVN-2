// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/commerce/actions", () => ({ askQuestion: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

const { QASection } = await import("./qa-section");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (words: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === words);

/** A question's Reply and Cancel stand on their own: each has the 40px press area (round 9, 31). */
describe("the Q&A's text actions", () => {
  it("Reply, then Cancel, each at the touch floor", () => {
    const item = { id: "q1", parent_id: null, body: "Does it fit a 2004?", created_at: "2026-12-01T00:00:00Z", authorName: "Lena", isSeller: false };
    act(() => root.render(<QASection listingId="l1" items={[item]} isLoggedIn isSeller path="/listings/l1" />));
    expect(button("Reply")?.className).toContain("jumplink--press");
    act(() => button("Reply")!.click());
    expect(button("Cancel")?.className).toContain("jumplink--press");
  });

  it("a reply is sent, not posted (round 9, residue)", () => {
    const item = { id: "q1", parent_id: null, body: "Does it fit a 2004?", created_at: "2026-12-01T00:00:00Z", authorName: "Lena", isSeller: false };
    act(() => root.render(<QASection listingId="l1" items={[item]} isLoggedIn isSeller path="/listings/l1" />));
    act(() => button("Reply")!.click());
    expect(host.textContent).toContain("Send reply");
    expect(host.textContent).not.toMatch(/\bPost/);
  });
});
