import { describe, expect, it } from "vitest";

import { liveLine, partsSaid, viewsSaid, waitingOnYou } from "./statements";

describe("Selling says each count in words, with its plural right (Tuner 6.3a)", () => {
  it("one of each is singular: never '1 orders'", () => {
    expect(waitingOnYou({ offers: 1, questions: 1, toDispatch: 1 })).toEqual([
      { count: "1 offer", rest: "waiting on you", href: "/offers" },
      { count: "1 question", rest: "to answer", href: "/listings" },
      { count: "1 order", rest: "to dispatch", href: "/orders?view=sales&status=paid" },
    ]);
  });

  it("two of each is plural, and the link's words still say what waits", () => {
    const waiting = waitingOnYou({ offers: 2, questions: 2, toDispatch: 2 });
    expect(waiting.map((item) => `${item.count} ${item.rest}`)).toEqual([
      "2 offers waiting on you",
      "2 questions to answer",
      "2 orders to dispatch",
    ]);
  });

  it("nothing waiting is said in words by the page, so none is listed", () => {
    expect(waitingOnYou({ offers: 0, questions: 0, toDispatch: 0 })).toEqual([]);
    expect(waitingOnYou({ offers: 0, questions: 3, toDispatch: 0 }).map((item) => item.count)).toEqual(["3 questions"]);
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
