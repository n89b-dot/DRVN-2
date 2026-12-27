import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADD_TO_CAR_SHOWN } from "./add-to-car-shown";

describe("Add to a car is hidden for launch", () => {
  it("is off", () => {
    expect(ADD_TO_CAR_SHOWN).toBe(false);
  });

  it("the order page offers it only when it is on", () => {
    const page = readFileSync("src/app/(product)/orders/[id]/page.tsx", "utf8");
    expect(page).toMatch(/const canAddToCar = ADD_TO_CAR_SHOWN && isBuyer/);
    // Every use on the page goes through that one name.
    expect(page.match(/<AddToCar\b/g)).toHaveLength(1);
    expect(page).toMatch(/canAddToCar && \(addedTo\.has\(item\.id\)/);
  });
});
