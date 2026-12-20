import { describe, expect, it } from "vitest";

import { initialOf } from "./format";

// One rule for a person's initial wherever there is no photo: the part
// card, the menu, a conversation, a profile (Tuner 6.1).
describe("initialOf", () => {
  it("is the first letter of the name, in capitals", () => {
    expect(initialOf("lena park")).toBe("L");
    expect(initialOf("Ørjan Ødegård")).toBe("Ø");
  });
  it("skips a handle's @ and leading spaces", () => {
    expect(initialOf("@sam")).toBe("S");
    expect(initialOf("  marisol")).toBe("M");
  });
  it("is a question mark with no name", () => {
    expect(initialOf("")).toBe("?");
    expect(initialOf(null)).toBe("?");
    expect(initialOf("@")).toBe("?");
  });
});
