import { describe, expect, it } from "vitest";

import { listingMarks } from "./listing-marks";

describe("Like and Save on a part's page", () => {
  it("are offered on a part for sale, reserved or sold", () => {
    for (const status of ["active", "reserved", "sold"]) {
      expect(listingMarks({ status, liked: false, saved: false }), status).toEqual({ like: true, save: true });
    }
  });

  it("are not offered on an archived, paused or draft part, which the database refuses", () => {
    for (const status of ["archived", "paused", "draft"]) {
      expect(listingMarks({ status, liked: false, saved: false }), status).toEqual({ like: false, save: false });
    }
  });

  it("stay for taking back a Save or a Like already made there", () => {
    expect(listingMarks({ status: "archived", liked: false, saved: true })).toEqual({ like: false, save: true });
    expect(listingMarks({ status: "archived", liked: true, saved: false })).toEqual({ like: true, save: false });
  });
});
