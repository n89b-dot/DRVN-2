import { describe, expect, it } from "vitest";

import { updateCardHref } from "./href";

describe("where an update's card leads", () => {
  it("opens the car the update is about, never a post page", () => {
    expect(updateCardHref({ carSlug: "shirayuki-s15" })).toBe("/cars/shirayuki-s15");
  });

  it("has nowhere to lead for an update with no car", () => {
    expect(updateCardHref({})).toBeNull();
    expect(updateCardHref({ carSlug: null })).toBeNull();
  });
});
