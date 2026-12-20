import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  LANDING_DESCRIPTION,
  LANDING_SUB,
  MARKETPLACE_DESCRIPTION,
  MARKETPLACE_SHARE_DESCRIPTION,
  MARKETPLACE_SHARE_TITLE,
  SITE_DESCRIPTION,
  carShareCard,
  initialsOf,
  listingShareCard,
  listingShareDescription,
  profileShareCard,
  sellerShareName,
} from "./share-copy";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const car = { is_public: true, year: 1993, make: "Mazda", model: "RX-7" };

describe("car-provenance claims (R-overclaim)", () => {
  // A source car is optional, so none of these may come back.
  const UNQUALIFIED = [
    /every part comes with its car/i,
    /car behind every part/i,
    /build behind every part/i,
    /every part shown with the car/i,
    /each one shown with the car it came from/i,
    /every part came off a real car/i,
    /every part you list carries its car/i,
    /a used part off a real modified car/i,
    /parts off real builds/i,
    /used parts off real builds/i,
    /parts from real builds/i,
  ];

  it("no shipped source makes an unqualified every-part-has-a-car claim", () => {
    const offenders = sourceFiles(join(process.cwd(), "src"))
      // The typography specimen shows type, not product claims.
      .filter((path) => !path.includes(join("(docs)", "docs")))
      .flatMap((path) => {
        const text = readFileSync(path, "utf8");
        return UNQUALIFIED.filter((pattern) => pattern.test(text)).map((pattern) => `${path}: ${pattern}`);
      });
    expect(offenders).toEqual([]);
  });

  it("every public description that names the car says it is there when the seller links one", () => {
    for (const text of [SITE_DESCRIPTION, LANDING_DESCRIPTION, LANDING_SUB, MARKETPLACE_DESCRIPTION, MARKETPLACE_SHARE_DESCRIPTION]) {
      expect(text).toMatch(/came off,? when the seller links one/);
    }
    expect(MARKETPLACE_SHARE_TITLE).not.toMatch(/real builds/i);
  });
});

describe("listing share-preview fallback (N80)", () => {
  it("uses the seller's description when there is one", () => {
    expect(listingShareDescription({ description: "  Takeoff Enkei wheels, set of four.  ", condition: "used", price_cents: 40000 }, car)).toBe(
      "Takeoff Enkei wheels, set of four.",
    );
    expect(listingShareDescription({ description: "x".repeat(300), condition: "new", price_cents: 100 }, null)).toHaveLength(155);
  });

  it("names a new part new, and claims no car when it has none", () => {
    const text = listingShareDescription({ description: null, condition: "new", price_cents: 12000 }, null);
    expect(text).toBe("New · $120 · for sale on DRVN.");
    expect(text).not.toMatch(/used|real modified car|off a/i);
  });

  it("names the source car only when it really has a public one", () => {
    expect(listingShareDescription({ description: "", condition: "used", price_cents: 12050 }, car)).toBe(
      "Used · $120.50 · off a 1993 Mazda RX-7, on DRVN.",
    );
    // A private (or unreadable) car is not something a visitor could open.
    expect(listingShareDescription({ description: null, condition: "like_new", price_cents: 5000 }, { ...car, is_public: false })).toBe(
      "Like new · $50 · for sale on DRVN.",
    );
    // The make alone is enough to say what it came off.
    expect(listingShareDescription({ description: null, condition: "for_parts", price_cents: 5000 }, { is_public: true, make: "Caterham" })).toBe(
      "For parts · $50 · off a Caterham, on DRVN.",
    );
  });

  it("leaves out a condition it doesn't know rather than guessing", () => {
    expect(listingShareDescription({ description: null, condition: null, price_cents: 5000 }, null)).toBe("$50 · for sale on DRVN.");
  });
});

describe("N1048: a listing's share card (work review #132)", () => {
  const ORIGIN = "https://proj.supabase.co";
  const SELLER = "11111111-1111-4111-8111-111111111111";
  const signed = `${ORIGIN}/storage/v1/object/sign/listing-images/${SELLER}/l-1/photo.webp?token=abc.def-ghi`;
  const canonical = `${ORIGIN}/storage/v1/object/public/listing-images/${SELLER}/l-1/photo.webp`;
  const listing = { title: "  Garrett  GTX3076R\nturbo ", price_cents: 145_000, status: "active" };
  let saved: string | undefined;
  beforeEach(() => { saved = process.env.NEXT_PUBLIC_SUPABASE_URL; process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGIN; });
  afterEach(() => { process.env.NEXT_PUBLIC_SUPABASE_URL = saved; });

  it("N1048: a listing on sale shows its title on one line, its price and its photo; a reserved or sold one says so and keeps them", () => {
    expect(listingShareCard(listing, signed)).toEqual({ title: "Garrett GTX3076R turbo", price: "$1,450", label: "For sale", photo: signed });
    expect(listingShareCard({ ...listing, status: "sold" }, signed)).toEqual({ title: "Garrett GTX3076R turbo", price: "$1,450", label: "Sold", photo: signed });
    // In someone's checkout or held by an accepted offer: a visitor can open it, and the page shows it with a Reserved badge.
    expect(listingShareCard({ ...listing, status: "reserved" }, signed)).toEqual({ title: "Garrett GTX3076R turbo", price: "$1,450", label: "Reserved", photo: signed });
  });

  it("N1048: a listing a visitor cannot open shows no photo and no price, and does not say it is for sale", () => {
    for (const status of ["draft", "paused", "archived", "removed", "constructor", "toString"]) {
      expect(listingShareCard({ ...listing, status }, signed), status).toMatchObject({ photo: null, price: "", label: "On DRVN" });
    }
    expect(listingShareCard(null, signed)).toEqual({ title: "A part on DRVN", price: "", label: "On DRVN", photo: null });
  });

  it("N1048: the photo is drawn only from a link signed for this render, on our own storage", () => {
    // The stored address of a private photo cannot be fetched; nor can anything that is not ours.
    expect(listingShareCard(listing, canonical).photo).toBeNull();
    expect(listingShareCard(listing, "http://169.254.169.254/latest/meta-data/").photo).toBeNull();
    expect(listingShareCard(listing, signed.replace(ORIGIN, "https://evil.example")).photo).toBeNull();
    expect(listingShareCard(listing, null).photo).toBeNull();
    expect(listingShareCard(listing, undefined).photo).toBeNull();
  });

  it("N1048: a long or empty title still makes a card", () => {
    expect(listingShareCard({ ...listing, title: "x".repeat(200) }, null).title).toBe(`${"x".repeat(89)}…`);
    expect(listingShareCard({ ...listing, title: "   " }, null).title).toBe("A part on DRVN");
    expect(listingShareCard({ ...listing, title: null }, null).title).toBe("A part on DRVN");
  });
});


describe("the car's, the member's and the seller's share images (Tuner 7.3e)", () => {
  const ORIGIN = "https://proj.supabase.co";
  const OWNER = "22222222-2222-4222-8222-222222222222";
  const signedCar = `${ORIGIN}/storage/v1/object/sign/car-images/${OWNER}/c-1/cover.webp?token=abc`;
  const canonicalCar = `${ORIGIN}/storage/v1/object/public/car-images/${OWNER}/c-1/cover.webp`;
  const avatar = `${ORIGIN}/storage/v1/object/public/avatars/${OWNER}/me.webp`;
  let saved: string | undefined;
  beforeEach(() => { saved = process.env.NEXT_PUBLIC_SUPABASE_URL; process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGIN; });
  afterEach(() => { process.env.NEXT_PUBLIC_SUPABASE_URL = saved; });

  it("a car is its year make model and its own photo, signed for this render", () => {
    const car = { year: 2019, make: "Volkswagen", model: "Golf R", is_public: true, cover_image_url: signedCar };
    expect(carShareCard(car)).toEqual({ title: "2019 Volkswagen Golf R", photo: signedCar });
    // The stored address of a signed photo cannot be fetched; nor can anything that is not ours.
    expect(carShareCard({ ...car, cover_image_url: canonicalCar }).photo).toBeNull();
    expect(carShareCard({ ...car, cover_image_url: "http://169.254.169.254/latest/meta-data/" }).photo).toBeNull();
    expect(carShareCard({ ...car, cover_image_url: null })).toEqual({ title: "2019 Volkswagen Golf R", photo: null });
  });

  it("a car nobody can open is a car on DRVN, with no photo", () => {
    expect(carShareCard(null)).toEqual({ title: "A car on DRVN", photo: null });
    expect(carShareCard({ year: 2019, make: "Volkswagen", model: "Golf R", is_public: false, cover_image_url: signedCar })).toEqual({ title: "A car on DRVN", photo: null });
  });

  it("a member is their name, their handle, their avatar or initials, and their cars, the main car first, four at most", () => {
    const profile = { username: "apexmarisol", display_name: "  Marisol   Apex ", avatar_url: avatar, main_car_id: "c3" };
    const cars = [
      { id: "c1", year: 2004, make: "Honda", model: "S2000" },
      { id: "c2", year: 1993, make: "Mazda", model: "RX-7" },
      { id: "c3", year: 2024, make: "Lotus", model: "Emira" },
      { id: "c4", year: 2019, make: "Volkswagen", model: "Golf R" },
      { id: "c5", year: 1999, make: "Nissan", model: "Skyline GT-R" },
    ];
    expect(profileShareCard(profile, cars)).toEqual({
      name: "Marisol Apex",
      handle: "@apexmarisol",
      initials: "MA",
      avatar,
      cars: ["2024 Lotus Emira", "2004 Honda S2000", "1993 Mazda RX-7", "2019 Volkswagen Golf R"],
    });
    expect(profileShareCard({ ...profile, display_name: null, avatar_url: "https://evil.example/a.png" }, [])).toMatchObject({ name: "@apexmarisol", initials: "A", avatar: null, cars: [] });
    expect(profileShareCard(null, cars)).toEqual({ name: "A member of DRVN", handle: "", initials: "D", avatar: null, cars: [] });
  });

  it("initials: two at most, from the first and last words", () => {
    expect(initialsOf("Marisol Apex")).toBe("MA");
    expect(initialsOf("Kaito de la Vega")).toBe("KV");
    expect(initialsOf("@tommy_k")).toBe("TK");
    expect(initialsOf("Čedomir")).toBe("Č");
    expect(initialsOf("  ")).toBe("D");
  });

  it("a seller is their own name, cut at forty letters, or their handle", () => {
    expect(sellerShareName({ display_name: " Rui  Matsuda ", username: "rui" })).toBe("Rui Matsuda");
    expect(sellerShareName({ display_name: null, username: "rui" })).toBe("@rui");
    expect(sellerShareName({ display_name: "A".repeat(60), username: "rui" })).toHaveLength(40);
    expect(sellerShareName(null)).toBeNull();
  });
});
