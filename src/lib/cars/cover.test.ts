import { describe, expect, it } from "vitest";

import { coverFirst } from "./cover";

const photo = (n: number) => ({ id: `i${n}`, url: `https://img.test/${n}.jpg` });

describe("a car's photos as its editor shows them: the cover first", () => {
  it("moves a cover that was marked without being moved to the front, the rest in their saved order", () => {
    const photos = [photo(1), photo(2), photo(3), photo(4)];
    expect(coverFirst(photos, photo(3).url).map((p) => p.id)).toEqual(["i3", "i1", "i2", "i4"]);
  });

  it("leaves the order alone when the cover is already first", () => {
    const photos = [photo(1), photo(2)];
    expect(coverFirst(photos, photo(1).url)).toBe(photos);
  });

  it("knows the cover among the photos whichever way each address was handed out", () => {
    const stored = (n: number) => `https://db.test/storage/v1/object/public/car-images/owner/car/${n}.webp`;
    const signed = (n: number) => `https://db.test/storage/v1/object/sign/car-images/owner/car/${n}.webp?token=abc.def`;
    const copy = (n: number) => `https://db.test/storage/v1/object/public/public-car-images/owner/car/${n}.webp`;
    const photos = [{ id: "i1", url: signed(1) }, { id: "i2", url: signed(2) }, { id: "i3", url: signed(3) }];
    expect(coverFirst(photos, stored(2)).map((p) => p.id)).toEqual(["i2", "i1", "i3"]);
    expect(coverFirst(photos, copy(3)).map((p) => p.id)).toEqual(["i3", "i1", "i2"]);
    // Another car's photo with the same file name is not this one.
    expect(coverFirst(photos, "https://db.test/storage/v1/object/public/car-images/owner/other/2.webp")).toBe(photos);
  });

  it("leaves the order alone when there is no cover, or the cover is not one of the photos", () => {
    const photos = [photo(1), photo(2)];
    expect(coverFirst(photos, null)).toBe(photos);
    expect(coverFirst(photos, "https://img.test/gone.jpg")).toBe(photos);
  });
});
