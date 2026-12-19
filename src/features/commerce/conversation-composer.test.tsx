// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ send: vi.fn(), refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }), unstable_rethrow: () => {} }));
vi.mock("./message-actions", () => ({ sendThreadMessage: mocks.send }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn() }));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn() }));
vi.mock("@/lib/hooks/useHydrated", () => ({ useHydrated: () => true }));

const { ConversationComposer, forgetDraftsForTest } = await import("./conversation-composer");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  forgetDraftsForTest();
  mocks.send.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const deals = [{ key: "order:o1", label: "Coilovers" }];
const box = () => host.querySelector("textarea")!;

function draw(meId = "me", otherId = "kaito") {
  act(() =>
    root.render(
      <ConversationComposer key={`${meId}:${otherId}`} meId={meId} otherId={otherId} otherFirstName="Kaito" deals={deals} defaultDealKey="order:o1" />,
    ),
  );
}

function type(words: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(box(), words);
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("review finding 2: a reply being written is never thrown away", () => {
  it("keeps the draft when the box is drawn again (opened from the peek, or come back to)", () => {
    draw();
    type("Still got the top mounts?");
    act(() => root.render(<div />));
    draw();
    expect(box().value).toBe("Still got the top mounts?");
  });

  it("a draft is the member's own: another account in the same tab starts empty", () => {
    draw("me");
    type("Still got the top mounts?");
    act(() => root.render(<div />));
    draw("someone-else");
    expect(box().value).toBe("");
  });

  it("a draft to one person never appears in another person's box", () => {
    draw("me", "kaito");
    type("Still got the top mounts?");
    act(() => root.render(<div />));
    draw("me", "marisol");
    expect(box().value).toBe("");
  });

  it("sending clears the draft", async () => {
    mocks.send.mockResolvedValue({ ok: true });
    draw();
    type("Sent this one");
    const send = [...host.querySelectorAll("button")].find((b) => /send/i.test(b.textContent ?? "") || /send/i.test(b.getAttribute("aria-label") ?? ""));
    await act(async () => send!.click());
    expect(mocks.send).toHaveBeenCalledTimes(1);
    act(() => root.render(<div />));
    draw();
    expect(box().value).toBe("");
  });
});
