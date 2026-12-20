import { describe, expect, it } from "vitest";

import { liveLine, needsYou, partsSaid, stockSaid, viewsSaid } from "./statements";

describe("Selling says each count in words, with its plural right (Tuner 6.3a)", () => {
  it("one of each is singular: never '1 orders'", () => {
    expect(needsYou({ offers: 1, counters: 0, questions: 1, toDispatch: 1 })).toEqual({
      state: "waiting",
      unchecked: null,
      items: [
        { count: "1 offer", rest: "waiting on you", href: "/offers?role=received" },
        { count: "1 question", rest: "to answer", href: "/listings" },
        { count: "1 order", rest: "to dispatch", href: "/orders?view=sales&status=paid" },
      ],
    });
  });

  it("two of each is plural, and each link's words say what waits", () => {
    const needs = needsYou({ offers: 2, counters: 0, questions: 2, toDispatch: 2 });
    expect(needs.state === "waiting" && needs.items.map((item) => `${item.count} ${item.rest}`)).toEqual([
      "2 offers waiting on you",
      "2 questions to answer",
      "2 orders to dispatch",
    ]);
  });

  it("nothing waiting, every read having worked, is said as nothing", () => {
    expect(needsYou({ offers: 0, counters: 0, questions: 0, toDispatch: 0 })).toEqual({ state: "nothing" });
    const some = needsYou({ offers: 0, counters: 0, questions: 3, toDispatch: 0 });
    expect(some.state === "waiting" && some.items.map((item) => item.count)).toEqual(["3 questions"]);
  });

  it("parts and views, one and many", () => {
    expect(partsSaid(1)).toBe("1 part");
    expect(partsSaid(4)).toBe("4 parts");
    expect(viewsSaid(1)).toBe("1 view");
    expect(viewsSaid(12480)).toBe("12,480 views");
  });

  it("the line under Live listings: views, drafts, and a new seller's first step", () => {
    expect(liveLine(4, 0, 0)).toBe("Eyes on your parts: none yet");
    expect(liveLine(4, 1240, 2)).toBe("Eyes on your parts: 1,240 views · 2 drafts");
    expect(liveLine(4, 1, 1)).toBe("Eyes on your parts: 1 view · 1 draft");
    expect(liveLine(0, 0, 0)).toBe("List the first part you took off.");
    expect(liveLine(0, 0, 3)).toBe("3 drafts saved.");
  });
});

describe("review finding 20: every waiting task keeps its own destination", () => {
  it("offers, questions and dispatch each link where they are answered, in a fixed order", () => {
    const needs = needsYou({ offers: 3, counters: 0, questions: 2, toDispatch: 1 });
    expect(needs.state === "waiting" && needs.items.map((item) => item.href)).toEqual([
      "/offers?role=received",
      "/listings",
      "/orders?view=sales&status=paid",
    ]);
  });

  it("with one read failed, the others still link to their own places", () => {
    const needs = needsYou({ offers: null, counters: 0, questions: 2, toDispatch: 4 });
    expect(needs.state === "waiting" && needs.items.map((item) => item.href)).toEqual([
      "/listings",
      "/orders?view=sales&status=paid",
    ]);
    expect(needs.state === "waiting" && needs.unchecked).toBe("offers");
  });
});

describe("a read that failed is never said as an empty shop (Tuner 6.3a, R2-05)", () => {
  it("one failed read with others waiting: what loaded is shown, and the failed one is named", () => {
    const needs = needsYou({ offers: 2, counters: 0, questions: null, toDispatch: 0 });
    expect(needs).toEqual({
      state: "waiting",
      unchecked: "questions",
      items: [{ count: "2 offers", rest: "waiting on you", href: "/offers?role=received" }],
    });
  });

  it("the dispatch read failed and nothing else waits: never 'Nothing is waiting on you'", () => {
    expect(needsYou({ offers: 0, counters: 0, questions: 0, toDispatch: null })).toEqual({
      state: "unchecked",
      unchecked: "orders to dispatch",
      clear: "No offers waiting, no counteroffers to answer and no questions to answer.",
    });
  });

  it("every read failed: all three are named, and nothing is said to be clear", () => {
    expect(needsYou({ offers: null, counters: null, questions: null, toDispatch: null })).toEqual({
      state: "unchecked",
      unchecked: "offers, counteroffers, questions and orders to dispatch",
      clear: null,
    });
  });

  it("a failed tally: Live listings and Sold say they couldn't load, never 'Nothing for sale yet'", () => {
    expect(stockSaid(null)).toEqual({ live: { kind: "failed" }, sold: { kind: "failed" } });
    expect(stockSaid({ live: 0, sold: 0 })).toEqual({ live: { kind: "none" }, sold: { kind: "none" } });
    expect(stockSaid({ live: 4, sold: 1 })).toEqual({
      live: { kind: "some", said: "4 parts" },
      sold: { kind: "some", said: "1 part" },
    });
  });

  it("views that couldn't be read are said so, not 'none yet'", () => {
    expect(liveLine(4, null, 2)).toBe("Eyes on your parts: couldn't load · 2 drafts");
  });
});
