import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { forgetEveryCopy, keptKey } from "@/lib/kept-listing";

import {
  KEPT_FOR_MS,
  PHOTO_KEPT_MS,
  agoSaid,
  copyFits,
  fromCopy,
  hasWork,
  keptFields,
  keptNotes,
  makeCopy,
  readCopy,
  savedListingRedirect,
  seedFields,
  stillHeld,
  type KeptCopy,
} from "./kept-copy";

const NOW = Date.UTC(2026, 11, 16, 12);
const HOUR = 60 * 60 * 1000;

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

function copy(over: Partial<KeptCopy> = {}): KeptCopy {
  return { v: 1, savedAt: NOW - HOUR, seed: "", fields: { title: "034 downpipe" }, photos: [], hadFloor: false, ...over };
}

describe("the copy of an unfinished listing kept in the browser (6.3e)", () => {
  it("keeps the listing's own fields, and never the lowest offer, the agent, the tick or the import", () => {
    const fields = keptFields(
      form([
        ["title", "034 downpipe"],
        ["price", "450.00"],
        ["chk_cracks", "no"],
        ["offer_floor", "300.00"],
        ["show_offer_floor", "on"],
        ["agent_on", "on"],
        ["agent_target", "420.00"],
        ["attest_accurate", "on"],
        ["import_id", "imp-1"],
        ["image_urls", "[]"],
        ["save_draft", ""],
      ]),
    );
    expect(fields).toEqual({ title: "034 downpipe", price: "450.00", chk_cracks: "no" });
  });

  it("is work only once something moved from where the form started", () => {
    const untouched = { condition: "used", part_miles_unit: "mi", shipping_mode: "flat", shipping: "0.00", fitments: "[]", title: "" };
    expect(hasWork({ fields: untouched, photos: [], hadFloor: false })).toBe(false);
    expect(hasWork({ fields: { ...untouched, title: "Downpipe" }, photos: [], hadFloor: false })).toBe(true);
    expect(hasWork({ fields: untouched, photos: [{ url: "u", alt: null }], hadFloor: false })).toBe(true);
    expect(hasWork({ fields: untouched, photos: [], hadFloor: true })).toBe(true);
    // A part begun from the garage starts filled in: that is not work.
    const seed = seedFields({ origin: "garage", title: "APR intake", carId: "car-1", modItemId: "mod-1" });
    expect(hasWork({ fields: { ...untouched, title: "APR intake", source_car_id: "car-1", mod_item_id: "mod-1" }, photos: [], hadFloor: false }, seed)).toBe(false);
    expect(hasWork({ fields: { ...untouched, title: "APR intake, boxed", source_car_id: "car-1" }, photos: [], hadFloor: false }, seed)).toBe(true);
  });

  it("is read back whole, and dropped after 14 days, when malformed, or from another version", () => {
    const made = makeCopy({ formData: form([["title", "Downpipe"]]), photos: [{ url: "u", alt: "a", width: 4, height: 3 }], hadFloor: true, seed: "mod:1", now: NOW });
    expect(readCopy(JSON.stringify(made), NOW + HOUR)).toEqual(made);
    expect(readCopy(JSON.stringify(made), NOW + KEPT_FOR_MS - 1)).not.toBeNull();
    expect(readCopy(JSON.stringify(made), NOW + KEPT_FOR_MS + 1)).toBeNull();
    expect(readCopy("{not json", NOW)).toBeNull();
    expect(readCopy(JSON.stringify({ ...made, v: 2 }), NOW)).toBeNull();
    expect(readCopy(null, NOW)).toBeNull();
    // A field it never keeps, written by hand, is not read back.
    expect(readCopy(JSON.stringify({ ...made, fields: { title: "x", offer_floor: "300.00" } }), NOW)?.fields).toEqual({ title: "x" });
  });

  it("is picked up by a plain new listing, or by the page it began on, and no other", () => {
    expect(copyFits(copy({ seed: "mod:1" }), "")).toBe(true);
    expect(copyFits(copy({ seed: "mod:1" }), "mod:1")).toBe(true);
    expect(copyFits(copy({ seed: "mod:1" }), "mod:2")).toBe(false);
    expect(copyFits(copy({ seed: "" }), "car:1")).toBe(false);
  });

  it("becomes the values a new form starts from", () => {
    const values = fromCopy(
      copy({
        fields: {
          title: "Downpipe",
          category: "performance",
          condition: "like_new",
          grade: "B",
          chk_cracks: "no",
          part_miles: "12000",
          part_miles_unit: "km",
          shipping_mode: "pickup_only",
          allows_collection: "on",
          fitments: JSON.stringify([{ make: "VW", model: "Golf R", year_start: 2015, year_end: 2019 }]),
          source_car_id: "car-1",
        },
      }),
      [{ url: "signed", alt: null }],
    );
    expect(values).toMatchObject({
      kept: true,
      title: "Downpipe",
      category: "performance",
      condition: "like_new",
      grade: "B",
      checklist: { cracks: "no" },
      partMiles: "12000",
      partMilesUnit: "km",
      shippingMode: "pickup_only",
      allowsCollection: true,
      fitment: [{ make: "VW", model: "Golf R", year_start: 2015, year_end: 2019 }],
      carId: "car-1",
      images: [{ url: "signed", alt: null }],
    });
  });

  it("says which photos didn't come back, and that the lowest offer needs typing again", () => {
    const two = copy({ photos: [{ url: "a", alt: null }, { url: "b", alt: null }], hadFloor: true });
    expect(keptNotes(two, 2)).toEqual(["Your lowest offer is never kept on this device: type it again."]);
    expect(keptNotes(two, 1)[0]).toMatch(/^1 of your photos wasn't kept: photos not saved in a listing are cleared after two days/);
    expect(keptNotes(two, 0)[0]).toMatch(/^Your 2 photos weren't kept/);
    expect(keptNotes(copy({ photos: [{ url: "a", alt: null }] }), 0)).toEqual([
      "Your photo wasn't kept: photos not saved in a listing are cleared after two days. Add it again.",
    ]);
  });

  it("brings back only uploads the server still holds, with two hours left before the sweep", () => {
    const at = (hours: number) => new Date(NOW - hours * HOUR).toISOString();
    const held = stillHeld(
      [
        { url: "fresh", created_at: at(3), consumed_at: null },
        { url: "nearly-swept", created_at: at(47), consumed_at: null },
        { url: "saved-elsewhere", created_at: at(3), consumed_at: at(2) },
      ],
      NOW,
    );
    expect([...held]).toEqual(["fresh"]);
    expect(PHOTO_KEPT_MS).toBe(46 * HOUR);
  });

  it("knows a save that went through by its redirect to the listing", () => {
    const thrown = (to: string) => {
      try {
        redirect(to);
      } catch (error) {
        return error;
      }
    };
    expect(savedListingRedirect(thrown("/listings/abc"))).toBe(true);
    expect(savedListingRedirect(thrown("/listings/abc/edit?saved=draft"))).toBe(true);
    expect(savedListingRedirect(thrown("/login"))).toBe(false);
    expect(savedListingRedirect(new Error("offline"))).toBe(false);
  });

  it("says when it was kept", () => {
    expect(agoSaid(NOW - 10_000, NOW)).toBe("just now");
    expect(agoSaid(NOW - 5 * 60_000, NOW)).toBe("5 minutes ago");
    expect(agoSaid(NOW - HOUR, NOW)).toBe("an hour ago");
    expect(agoSaid(NOW - 26 * HOUR, NOW)).toBe("yesterday");
    expect(agoSaid(NOW - 5 * 24 * HOUR, NOW)).toBe("5 days ago");
  });

  it("is kept under the member's id, and signing out forgets every copy", () => {
    const store = new Map<string, string>([
      [keptKey("member-1"), "{}"],
      [keptKey("member-2"), "{}"],
      ["ls-theme", "night"],
    ]);
    const storage = {
      get length() {
        return store.size;
      },
      key: (i: number) => [...store.keys()][i] ?? null,
      removeItem: (key: string) => void store.delete(key),
    };
    forgetEveryCopy(storage);
    expect([...store.keys()]).toEqual(["ls-theme"]);
  });
});
