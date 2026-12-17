import { describe, expect, it, vi } from "vitest";

vi.mock("./view-events", () => ({ MarketplaceViewEvent: () => null }));

const { vehicleEscape } = await import("./results");

/** Nothing listed for a car: the way out says what it clears (round 9, 11). */
describe("the way out of an empty search for a car", () => {
  it("shows all parts when the car was the only thing narrowing it", () => {
    expect(vehicleEscape({ vehicle: "bmw-m3" }).label).toBe("Show all parts");
  });

  it("says it clears the car, and no more, when words, a category or a filter stay", () => {
    for (const params of [{ vehicle: "bmw-m3", q: "coilovers" }, { vehicle: "bmw-m3", category: "wheels-tires" }, { vehicle: "bmw-m3", condition: "used" }]) {
      expect(vehicleEscape(params).label).toBe("Clear vehicle");
    }
  });
});
