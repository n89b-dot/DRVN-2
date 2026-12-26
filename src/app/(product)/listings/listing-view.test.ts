import { describe, expect, it } from "vitest";

import { questionAlert } from "./listing-view";

describe("questionAlert", () => {
  it("names a part only when its questions are all of them", () => {
    expect(questionAlert(1, [{ id: "l1", title: "KW V3 kit", count: 1 }])).toEqual({ words: "A buyer asked about the KW V3 kit.", href: "/listings/l1", button: "Answer it" });
    expect(questionAlert(3, [{ id: "l1", title: "KW V3 kit", count: 3 }])?.words).toBe("Buyers asked about the KW V3 kit.");
    expect(questionAlert(3, [{ id: "l1", title: "KW V3 kit", count: 1 }])?.words).toBe("Buyers asked about your listings.");
    expect(questionAlert(3, [{ id: "l1", title: "A", count: 2 }, { id: "l2", title: "B", count: 1 }])).toMatchObject({ href: "/listings/l1", button: "Answer them" });
  });

  it("always gives a way to it, and is singular for one", () => {
    expect(questionAlert(1, [])).toEqual({ words: "A buyer asked about one of your listings.", href: "/notifications", button: "Answer it" });
    expect(questionAlert(0, [])).toBeNull();
  });
});
