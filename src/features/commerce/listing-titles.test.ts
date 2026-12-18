import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { describeParts, readableListingTitles } from "./listing-titles";

describe("checkout part names (review finding 1)", () => {
  it("names readable parts and folds every unreadable one into one phrase", () => {
    expect(describeParts(["Intercooler"])).toBe("Intercooler");
    expect(describeParts([null])).toBe("An unavailable part");
    expect(describeParts(["Intercooler", null])).toBe("Intercooler, an unavailable part");
    expect(describeParts([null, "Downpipe", null])).toBe("Downpipe, 2 unavailable parts");
  });

  it("a failed read names nothing", async () => {
    const chain = { select: () => chain, in: async () => ({ data: null, error: { message: "down" } }) };
    const titles = await readableListingTitles({ from: () => chain } as never, ["listing-1"]);
    expect(titles.size).toBe(0);
  });
});
