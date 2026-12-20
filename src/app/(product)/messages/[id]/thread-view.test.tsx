// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { TimelineMessage } from "@/features/commerce/conversation-timeline";

/**
 * Review finding 18: "new messages" counts the messages that arrived below
 * the reader, by identity. The window stops growing at 100, so its length
 * can't say how many came. Review finding 17: a failed refresh keeps the
 * thread last shown and says so.
 */

vi.mock("@/features/commerce/conversation-composer", () => ({
  ConversationComposer: ({ floating }: { floating?: ReactNode }) => <div data-testid="composer">{floating}</div>,
}));
vi.mock("@/features/commerce/live-messages", () => ({ LiveConversation: () => null }));
vi.mock("@/features/commerce/offer-decision", () => ({ OfferDecision: () => null, offerWaitsOnReader: () => false }));

const { ThreadView } = await import("./thread-view");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ME = "me";
let host: HTMLDivElement;
let root: Root;

function message(n: number, over: Partial<TimelineMessage> = {}): TimelineMessage {
  return {
    id: `m${n}`,
    sender_id: "them",
    body: `message ${n}`,
    created_at: new Date(Date.UTC(2026, 11, 18, 10, 0, n)).toISOString(),
    kind: "message",
    dealKey: null,
    photos: [],
    read_at: null,
    ...over,
  };
}

/** The newest `size` of messages 1..last, as loadThread's window gives them. */
function windowTo(last: number, size = 100, extra: TimelineMessage[] = []) {
  const all = [...Array.from({ length: last }, (_, i) => message(i + 1)), ...extra];
  return all.slice(-size);
}

function draw(messages: TimelineMessage[], loadFailed = false, viewingHistory = false) {
  act(() => {
    root.render(
      <ThreadView
        conversationId="c1"
        me={ME}
        otherId="them"
        otherName="Sam"
        messages={messages}
        events={[]}
        loadFailed={loadFailed}
        aboutLabels={{}}
        liveOffers={[]}
        composerDeals={[]}
        composerDefault={null}
        hasEarlier
        earliest={messages[0]?.created_at ?? null}
        viewingHistory={viewingHistory}
        basePath="/messages/c1"
        initialTimeZone="UTC"
      />,
    );
  });
}

function scrollAway() {
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 100_000 });
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
}

/** Calls that took the reader to the latest. jsdom draws nothing, so the end
 *  of the thread is given a box for scrollToLatest to act on. */
const toLatest = vi.fn();

const button = () => [...host.querySelectorAll("button")].find((b) => /new message/i.test(b.textContent ?? ""));

beforeEach(() => {
  toLatest.mockClear();
  Element.prototype.scrollIntoView = toLatest;
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 0 });
});

it("counts arrivals past a full window of 100, and keeps counting", () => {
  draw(windowTo(100));
  scrollAway();

  draw(windowTo(102));
  expect(button()?.textContent).toContain("2 new messages");

  draw(windowTo(103));
  expect(button()?.textContent).toContain("3 new messages");

  // A refresh that brings nothing changes nothing.
  draw(windowTo(103));
  expect(button()?.textContent).toContain("3 new messages");

  // A lifecycle line is not a message.
  draw(windowTo(103, 100, [message(104, { kind: "event", body: "Offer accepted" })]));
  expect(button()?.textContent).toContain("3 new messages");

  // Pressing it takes the reader to the latest and clears the count.
  act(() => button()?.click());
  expect(button()).toBeUndefined();
});

it("more arrivals than the window holds says New messages, with no number", () => {
  draw(windowTo(100));
  scrollAway();
  draw(windowTo(300));
  expect(button()?.textContent).toMatch(/^New messages/);
});

it("review finding 17: a failed refresh keeps the thread shown and says so", () => {
  draw(windowTo(3));
  expect(host.textContent).toContain("message 3");

  draw([], true);
  expect(host.textContent).toContain("message 3");
  expect(host.textContent).toContain("We couldn't refresh this conversation");
  expect(host.querySelector('[data-testid="composer"]')).not.toBeNull();
  expect(host.textContent).not.toContain("Nothing said yet");

  draw(windowTo(4));
  expect(host.textContent).toContain("message 4");
  expect(host.textContent).not.toContain("We couldn't refresh");
});

it("review finding 17: a first read that failed never says nothing was said", () => {
  draw([], true);
  expect(host.textContent).toContain("We couldn't load these messages");
  expect(host.textContent).not.toContain("Nothing said yet");
});

// Second review, finding 15.
it("a refresh with nothing new leaves a reader in history alone, even when the latest is their own", () => {
  const thread = (extra: TimelineMessage[] = []) => windowTo(30, 100, [message(31, { sender_id: ME }), ...extra]);
  draw(thread());
  expect(toLatest).toHaveBeenCalledTimes(1);
  scrollAway();
  toLatest.mockClear();

  // The 20-second refresh: the same messages in a new array, twice.
  draw(thread());
  draw(thread());
  expect(toLatest).not.toHaveBeenCalled();
  expect(button()).toBeUndefined();

  // One comes in: counted, and the reader stays where they are.
  draw(thread([message(32)]));
  expect(button()?.textContent).toContain("1 new message");
  expect(toLatest).not.toHaveBeenCalled();

  // Their own, newly arrived, is followed and clears the count; once.
  const sent = [message(32), message(33, { sender_id: ME })];
  draw(thread(sent));
  expect(toLatest).toHaveBeenCalledTimes(1);
  expect(button()).toBeUndefined();
  scrollAway();
  draw(thread(sent));
  expect(toLatest).toHaveBeenCalledTimes(1);
});

// Third review, finding 7.
it("their own message and a reply arriving in one refresh leave a reader in history where they are, counting the reply", () => {
  draw(windowTo(30));
  scrollAway();
  toLatest.mockClear();
  const both = [message(31, { sender_id: ME }), message(32)];
  draw(windowTo(30, 100, both));
  expect(toLatest).not.toHaveBeenCalled();
  expect(button()?.textContent).toContain("1 new message");

  // The other way round, their own is the latest: followed, as ever.
  draw(windowTo(30, 100, [...both, message(33), message(34, { sender_id: ME })]));
  expect(toLatest).toHaveBeenCalledTimes(1);
  expect(button()).toBeUndefined();
});

it("a reader at the latest is taken to a new message, and left alone by a refresh without one", () => {
  draw(windowTo(30));
  toLatest.mockClear();
  draw(windowTo(30));
  expect(toLatest).not.toHaveBeenCalled();
  draw(windowTo(31));
  expect(toLatest).toHaveBeenCalledTimes(1);
  expect(button()).toBeUndefined();
});

// Second review, finding 16.
it("back from earlier messages with nothing new: at the latest, no count, then counting again", () => {
  const latest = () => windowTo(300);
  const earlier = () => windowTo(200);
  draw(latest());
  scrollAway();
  draw(earlier(), false, true);
  scrollAway();
  toLatest.mockClear();

  draw(latest());
  expect(button()).toBeUndefined();
  expect(toLatest).toHaveBeenCalledTimes(1);

  scrollAway();
  draw(latest());
  expect(button()).toBeUndefined();
  draw(windowTo(301));
  expect(button()?.textContent).toContain("1 new message");
});

it("back from earlier messages when that read fails: the next good read counts nothing", () => {
  draw(windowTo(300));
  scrollAway();
  draw(windowTo(200), false, true);
  // The earlier window stays on screen, at the latest's address.
  draw([], true);
  scrollAway();
  draw(windowTo(300));
  expect(button()).toBeUndefined();
});
