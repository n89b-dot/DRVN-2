// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Second review, finding 1: both members read the same conversation, so a tab
 * left open while the other one signs in draws the same thread for a new
 * viewer. The real pane, thread and composer, with no key of the test's own.
 */

const mocks = vi.hoisted(() => ({ thread: vi.fn(), upload: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), unstable_rethrow: () => {} }));
vi.mock("@/features/commerce/conversations", () => ({
  loadThread: mocks.thread, markConversationRead: async () => {}, unreadShown: () => [],
}));
vi.mock("@/features/commerce/message-actions", () => ({ sendThreadMessage: vi.fn() }));
vi.mock("@/features/commerce/live-messages", () => ({ LiveConversation: () => null }));
vi.mock("@/features/commerce/offer-decision", () => ({ OfferDecision: () => null, offerWaitsOnReader: () => false }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: mocks.upload }));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: async () => {} }));
vi.mock("@/lib/notifications-read", () => ({ markNotificationsReadForPage: async () => {} }));
vi.mock("@/lib/viewer-timezone-server", () => ({ readerTimeZone: async () => "UTC" }));
vi.mock("@/components/commerce", () => ({ ConversationHead: () => null, DealCard: () => null }));
vi.mock("./[id]/person-more", () => ({ PersonMore: () => null }));

const { loadConversationPane } = await import("./conversation-pane");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  URL.createObjectURL = () => "blob:private";
  URL.revokeObjectURL = () => {};
  mocks.thread.mockImplementation(async (_: unknown, __: string, target: { otherId: string }) => ({
    person: { id: target.otherId, name: target.otherId, firstName: target.otherId, username: null, avatar: null },
    deals: [{ key: "order:o1", kind: "order", title: "Coilovers", label: "Order", active: true, side: "buying", href: "/orders/o1", image: null, tone: "quiet", state: null, amountCents: 100, action: null }],
    events: [], messages: [], hasEarlier: false, earliest: null, lastMessageDealKey: null, offers: [], messagesFailed: false,
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function draw(me: string, otherId: string) {
  const { pane } = await loadConversationPane({
    supabase: {} as never, me, target: { conversationId: "c1", otherId, dealKey: null }, routeId: "c1", open: true,
  });
  await act(async () => root.render(pane));
}
const box = () => host.querySelector("textarea")!;
const send = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Send")!;
const nothingOfAnnas = () => {
  expect(box().value).toBe("");
  expect(host.querySelector('img[src="blob:private"]')).toBeNull();
  expect(send().disabled).toBe(true);
};

it("switching participants in the mounted conversation clears the old viewer's reply", async () => {
  let finish!: (result: object) => void;
  mocks.upload.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  await draw("anna", "ben");
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(box(), "Private to Ben");
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File(["x"], "private.jpg", { type: "image/jpeg" });
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  expect(host.querySelector('img[src="blob:private"]')).not.toBeNull();

  await draw("ben", "anna");
  nothingOfAnnas();
  act(() => root.render(<div />));
  await draw("ben", "anna");
  nothingOfAnnas();
  await act(async () => finish({ uploaded: [{ file, path: "anna/ben/private.jpg", url: "https://x.test/p" }], failed: [] }));
  nothingOfAnnas();
});

// Third review: the case above changes the recipient too, so a draft kept by
// recipient alone would pass it. Here both members write to the same person.
it("a reply kept in the tab belongs to the member who wrote it, not only to who it is for", async () => {
  await draw("anna", "cara");
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(box(), "Anna to Cara");
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await draw("ben", "cara");
  nothingOfAnnas();
  await draw("anna", "cara");
  expect(box().value).toBe("Anna to Cara");
});
