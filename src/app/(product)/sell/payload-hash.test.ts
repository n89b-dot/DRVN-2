import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { creationPayloadHash, editPayloadHash } from "./payload-hash";

const photo = (name: string, size?: [number, number]) => ({
  url: `https://proj.supabase.co/storage/v1/object/public/listing-images/me/${name}.webp`,
  alt: name === "a" ? "Front" : null,
  ...(size ? { width: size[0], height: size[1] } : {}),
});
const creation = (images: ReturnType<typeof photo>[]) => ({
  asDraft: false,
  fields: { title: "Intake", price_cents: 12500 },
  fitments: [],
  altNumbers: [],
  images,
  modItemId: "",
  importId: "import-1",
});
const edit = (images: ReturnType<typeof photo>[] | null) => ({
  listing: "listing-1",
  expected: "2026-12-16T09:00:00Z",
  fields: { title: "Intake", price_cents: 12500 },
  images,
  fitments: [],
  altNumbers: [],
});

describe("a save's hash leaves a photo's size out (Tuner 5.1)", () => {
  it("is the same for a new listing with and without sizes", () => {
    expect(creationPayloadHash(creation([photo("a", [1600, 1200]), photo("b", [1080, 1080])]))).toBe(
      creationPayloadHash(creation([photo("a"), photo("b")])),
    );
  });

  it("is the same for an edit with and without sizes", () => {
    expect(editPayloadHash(edit([photo("a", [1600, 1200]), photo("b")]))).toBe(editPayloadHash(edit([photo("a"), photo("b")])));
    expect(editPayloadHash(edit(null))).toBe(editPayloadHash(edit(null)));
  });

  it("still changes with the photos, their order and their words", () => {
    const base = creationPayloadHash(creation([photo("a"), photo("b")]));
    expect(creationPayloadHash(creation([photo("b"), photo("a")]))).not.toBe(base);
    expect(creationPayloadHash(creation([photo("a")]))).not.toBe(base);
    expect(creationPayloadHash(creation([{ ...photo("a"), alt: "Back" }, photo("b")]))).not.toBe(base);
    expect(editPayloadHash(edit([photo("a")]))).not.toBe(editPayloadHash(edit(null)));
  });

  it("is the hash the actions made before sizes existed, so a save sent across the deploy is still recognised", () => {
    const images = [photo("a"), photo("b")];
    const before = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
    const c = creation(images);
    expect(creationPayloadHash(c)).toBe(
      before({ asDraft: c.asDraft, fields: c.fields, fitments: c.fitments, altNumbers: c.altNumbers, images, modItemId: c.modItemId, importId: c.importId }),
    );
    const e = edit(images);
    expect(editPayloadHash(e)).toBe(
      before({ listing: e.listing, expected: e.expected, fields: e.fields, images, fitments: e.fitments, altNumbers: e.altNumbers }),
    );
  });
});
