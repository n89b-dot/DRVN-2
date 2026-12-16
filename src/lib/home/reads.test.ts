import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitLine } from "@/lib/marketplace/fitment";
import type { ListingCardData } from "@/components/ui";

/**
 * Home's reads against a small pretend database. It answers the same
 * questions the real one is asked (marketplace_page with a vehicle and a
 * position, the listings table for followed sellers, the counts), so these
 * tests prove what Home does with the answers: who is left out, what is said
 * on a card, that no part is shown twice and that a later page reads on from
 * the last.
 */

type Part = {
  id: string;
  seller_id: string;
  published_at: string;
  source_car_id: string | null;
  /** The vehicle filters this part answers to ("12-340|2003", "12"). */
  vehicles: string[];
  status?: string;
};

const db = vi.hoisted(() => ({
  parts: [] as Part[],
  cars: [] as Record<string, unknown>[],
  mainCarId: null as string | null,
  follows: [] as string[],
  saved: [] as string[],
  liked: [] as string[],
  fitments: [] as { listing_id: string; make: string; model: string; year_start: number | null; year_end: number | null }[],
  sourceCars: [] as { id: string; make: string; model: string }[],
  profiles: [] as { id: string; username: string | null; display_name: string | null; avatar_url: string | null }[],
  suggested: { data: [] as Record<string, unknown>[] | null, error: null as { code: string; message: string } | null },
  asked: [] as { kind: string; name: string; args?: Record<string, unknown>; calls: [string, unknown[]][] }[],
}));

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: (name: string, args: Record<string, unknown>) => {
      db.asked.push({ kind: "admin-rpc", name, args, calls: [] });
      return Promise.resolve(db.suggested);
    },
  }),
}));
// The Marketplace's own card builder, standing in: one card a row, the
// seller's name from the row. Positions keep their real encoding.
vi.mock("@/lib/marketplace/query", async (original) => ({
  ...(await original<typeof import("@/lib/marketplace/query")>()),
  hydrateListingCards: async (_client: unknown, rows: { id: string; seller_id: string }[]): Promise<ListingCardData[]> =>
    rows.map((row) => ({
      id: row.id,
      title: `Part ${row.id}`,
      price_cents: 1000,
      condition: "used",
      location: null,
      cover_url: null,
      seller_id: row.seller_id,
      seller: { name: `Seller ${row.seller_id}` },
    })),
}));

const { loadHome, loadHomeSectionPage } = await import("./reads");
const { CAR_BLOCK_SIZE, FOLLOWED_BATCH_SIZE, HOME_PAGE_SIZE, MAX_SELLER_RUN } = await import("./rules");

const ME = "me";

function newestFirst(parts: Part[]): Part[] {
  return [...parts].sort((a, b) => (a.published_at === b.published_at ? (a.id < b.id ? 1 : -1) : a.published_at < b.published_at ? 1 : -1));
}

function after(parts: Part[], at: string | undefined, id: string | undefined): Part[] {
  if (!at || !id) return parts;
  // Compared as times, as the database does: the position may spell the
  // same instant another way.
  const then = Date.parse(at);
  return parts.filter((p) => Date.parse(p.published_at) < then || (Date.parse(p.published_at) === then && p.id < id));
}

function answer(kind: string, name: string, args: Record<string, unknown> | undefined, calls: [string, unknown[]][]) {
  const call = (method: string) => calls.find(([m]) => m === method)?.[1];
  const forSale = newestFirst(db.parts.filter((p) => (p.status ?? "active") === "active"));
  if (kind === "rpc" && name === "marketplace_page") {
    const vehicle = String(args?.p_vehicle ?? "");
    const key = vehicle && args?.p_vyear ? `${vehicle}|${args.p_vyear}` : vehicle;
    const rows = after(vehicle ? forSale.filter((p) => p.vehicles.includes(key)) : forSale, args?.p_after_created as string, args?.p_after_id as string);
    return { data: rows.slice(0, Number(args?.p_limit)), error: null };
  }
  if (kind === "rpc" && name === "marketplace_count") {
    const key = args?.p_vyear ? `${args.p_vehicle}|${args.p_vyear}` : String(args?.p_vehicle);
    return { data: forSale.filter((p) => p.vehicles.includes(key)).length, error: null };
  }
  if (name === "profiles") {
    if (call("single")) return { data: { display_name: "Marisol Vega", username: "marisol", main_car_id: db.mainCarId, main_car: null }, error: null };
    const ids = call("in")?.[1] as string[];
    return { data: db.profiles.filter((p) => ids.includes(p.id)), error: null };
  }
  if (name === "cars") {
    const ids = call("in")?.[1] as string[] | undefined;
    if (ids) return { data: db.sourceCars.filter((c) => ids.includes(c.id)), error: null };
    return { data: db.cars, count: db.cars.length, error: null };
  }
  if (name === "follows") return { data: db.follows.map((target_id) => ({ target_id })), error: null };
  if (name === "saves" || name === "likes") {
    const ids = call("in")?.[1] as string[];
    return { data: (name === "saves" ? db.saved : db.liked).filter((id) => ids.includes(id)).map((target_id) => ({ target_id })), error: null };
  }
  if (name === "listing_fitments") {
    const ids = call("in")?.[1] as string[];
    return { data: db.fitments.filter((f) => ids.includes(f.listing_id)), error: null };
  }
  if (name === "listings") {
    const sellers = call("in")?.[1] as string[];
    const own = call("neq")?.[1] as string;
    const position = /published_at\.lt\."([^"]+)",and\(published_at\.eq\."[^"]+",id\.lt\.([^)]+)\)/.exec(String(call("or")?.[0] ?? ""));
    const rows = after(forSale.filter((p) => sellers.includes(p.seller_id) && p.seller_id !== own), position?.[1], position?.[2]);
    return { data: rows.slice(0, Number(call("limit")?.[0])), error: null };
  }
  throw new Error(`the pretend database was asked something new: ${kind} ${name}`);
}

/** A client whose every chain is recorded and answered when awaited. */
function client() {
  const ask = (kind: string, name: string, args?: Record<string, unknown>) => {
    const record = { kind, name, args, calls: [] as [string, unknown[]][] };
    db.asked.push(record);
    const chain: unknown = new Proxy(
      {},
      {
        get(_target, prop: string) {
          if (prop === "then") {
            return (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
              try {
                resolve(answer(kind, name, args, record.calls));
              } catch (error) {
                reject(error);
              }
            };
          }
          return (...callArgs: unknown[]) => {
            record.calls.push([prop, callArgs]);
            return chain;
          };
        },
      }
    );
    return chain;
  };
  return { from: (name: string) => ask("from", name), rpc: (name: string, args: Record<string, unknown>) => ask("rpc", name, args) } as never;
}

let minute = 0;
/** A part, each one listed a minute before the last. */
function part(id: string, seller_id: string, vehicles: string[] = [], extra: Partial<Part> = {}): Part {
  minute += 1;
  const at = new Date(Date.UTC(2026, 11, 1, 12, 0, 0) - minute * 60_000).toISOString().replace(".000Z", "+00:00");
  return { id, seller_id, published_at: at, source_car_id: null, vehicles, ...extra };
}

/** A part's id as the database has it: a position only carries a uuid. */
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const M3 = { id: "car-m3", slug: "m3", make: "BMW", model: "M3", year: 2003, cover_image_url: null, created_at: "2026-02-01T00:00:00+00:00", catalog_make_id: 12, catalog_model_id: 340, owner_id: ME };
const SILVIA = { id: "car-s15", slug: "s15", make: "Nissan", model: "Silvia", year: 1999, cover_image_url: null, created_at: "2026-03-01T00:00:00+00:00", catalog_make_id: 40, catalog_model_id: 900, owner_id: ME };
const FOR_M3 = ["12-340|2003", "12"];
const FOR_SILVIA = ["40-900|1999", "40"];

const ids = (cards: { id: string }[]) => cards.map((card) => card.id);
const everyPartOn = (home: Awaited<ReturnType<typeof loadHome>>) => [
  ...home.blocks.flatMap((block) => ids(block.cards)),
  ...ids(home.followed?.cards ?? []),
  ...ids(home.followed?.run.held ?? []),
  ...ids(home.makes?.cards ?? []),
  ...ids(home.newest.cards),
];

beforeEach(() => {
  minute = 0;
  Object.assign(db, { parts: [], cars: [], mainCarId: null, follows: [], saved: [], liked: [], fitments: [], sourceCars: [], profiles: [], asked: [] });
  db.suggested = { data: [], error: null };
});

describe("Home's first screen (H-7 to H-12)", () => {
  it("a member with no car gets Newly listed and the offer, and no car is asked about (H-11)", async () => {
    db.parts = [part("a", "s1"), part("b", "s2")];
    const home = await loadHome(client(), ME);
    expect(home.plan.askWhatYouDrive).toBe(true);
    expect(home.blocks).toEqual([]);
    expect(home.forYourCarsLine).toBeNull();
    expect(home.followed).toBeNull();
    expect(home.makes).toBeNull();
    expect(ids(home.newest.cards)).toEqual(["a", "b"]);
    expect(db.asked.filter((q) => q.name === "marketplace_page" && q.args?.p_vehicle)).toEqual([]);
    expect(db.asked.some((q) => q.name === "listings")).toBe(false);
  });

  it("marks the parts the member has saved and liked, in one read of each for the screen", async () => {
    db.parts = [part("a", "s1"), part("b", "s2"), part("c", "s3")];
    db.saved = ["b"];
    db.liked = ["a", "b"];
    const home = await loadHome(client(), ME);
    const card = (id: string) => home.newest.cards.find((c) => c.id === id);
    expect([card("a")?.viewer_liked, card("b")?.viewer_liked, card("c")?.viewer_liked]).toEqual([true, true, false]);
    expect([card("a")?.viewer_saved, card("b")?.viewer_saved, card("c")?.viewer_saved]).toEqual([false, true, false]);
    expect(db.asked.filter((q) => q.name === "likes")).toHaveLength(1);
  });

  it("a member who follows nobody has no followed section, and the listings table is not read", async () => {
    db.cars = [M3];
    db.parts = [part("a", "s1", FOR_M3)];
    const home = await loadHome(client(), ME);
    expect(home.plan.fromSellers).toBe(false);
    expect(home.followed).toBeNull();
    expect(db.asked.some((q) => q.name === "listings")).toBe(false);
  });

  it("leaves the member's own parts out of every section, and out of a car's count (H-9)", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.parts = [part("mine-1", ME, FOR_M3), part("a", "s1", FOR_M3), part("mine-2", ME), part("b", "s2", ["12"]), part("c", "s3")];
    const home = await loadHome(client(), ME);
    expect(everyPartOn(home).filter((id) => id.startsWith("mine"))).toEqual([]);
    expect(everyPartOn(home).sort()).toEqual(["a", "b", "c"]);
    // The Marketplace would count two for the car; one of them is the member's.
    expect(home.cars[0].count).toBe(1);
  });

  it("shows no part twice: each section takes what the ones above it did not (H-8)", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    // Every part is for the M3, from a followed seller, of the make, and new.
    db.parts = Array.from({ length: 40 }, (_, i) => part(`p${String(i).padStart(2, "0")}`, i % 2 ? "s1" : "s2", FOR_M3));
    const home = await loadHome(client(), ME);
    const shown = everyPartOn(home);
    expect(new Set(shown).size).toBe(shown.length);
    expect(home.blocks[0].cards).toHaveLength(CAR_BLOCK_SIZE);
    expect(ids(home.blocks[0].cards)).toEqual(["p00", "p01", "p02", "p03", "p04", "p05"]);
    // The followed section starts where the block stopped, not at the top again.
    expect(home.followed?.cards[0].id).toBe("p07");
    expect(home.makes?.cards.length).toBe(HOME_PAGE_SIZE);
    expect(home.newest.cards.length).toBeGreaterThan(0);
    expect(home.seen.sort()).toEqual([...shown].sort());
  });

  it("gives each car its own block, main car first, and says why by the evidence (H-8, H-9, FT-2)", async () => {
    db.cars = [SILVIA, M3];
    db.mainCarId = M3.id;
    db.sourceCars = [{ id: "donor", make: "bmw", model: "m3" }];
    db.parts = [
      part("stated", "s1", FOR_M3),
      part("off-one", "s2", FOR_M3, { source_car_id: "donor" }),
      part("silvia", "s3", FOR_SILVIA),
    ];
    db.fitments = [
      { listing_id: "stated", make: "BMW", model: "M3", year_start: 2001, year_end: 2006 },
      { listing_id: "silvia", make: "Nissan", model: "Silvia", year_start: null, year_end: null },
    ];
    const home = await loadHome(client(), ME);
    expect(home.blocks.map((block) => block.car.id)).toEqual(["car-m3", "car-s15"]);
    expect(home.blocks[0].href).toBe("/marketplace?vehicle=12-340&vyear=2003");
    const line = (id: string) => fitLine(home.blocks.flatMap((block) => block.cards).find((card) => card.id === id)?.fit)?.text;
    expect(line("stated")).toBe("Fits your 2003 BMW M3");
    expect(line("off-one")).toBe("Same model as yours, check it fits");
    expect(line("silvia")).toBe("Fits your 1999 Nissan Silvia");
    expect(home.forYourCarsLine).toBe("That's everything for your cars right now");
    expect(home.cars.map((row) => [row.car.id, row.count])).toEqual([["car-m3", 2], ["car-s15", 1]]);
  });

  it("says nothing is listed when no car has a part, and that line is the whole section (H-10)", async () => {
    db.cars = [M3];
    db.parts = [part("other", "s1")];
    const home = await loadHome(client(), ME);
    expect(home.blocks).toEqual([]);
    expect(home.forYourCarsLine).toBe("Nothing is listed for your cars yet");
    expect(home.makes).toBeNull();
    expect(home.cars[0].count).toBe(0);
  });

  it("does not say that's everything when a car has more parts than its block shows", async () => {
    db.cars = [M3];
    db.parts = Array.from({ length: CAR_BLOCK_SIZE + 3 }, (_, i) => part(`p${i}`, "s1", ["12-340|2003"]));
    const home = await loadHome(client(), ME);
    expect(home.blocks[0].cards).toHaveLength(CAR_BLOCK_SIZE);
    expect(home.forYourCarsLine).toBeNull();
  });

  it("a car the catalogue does not know has no block and no count, and nothing is claimed about it", async () => {
    db.cars = [{ ...M3, catalog_make_id: null, catalog_model_id: null }];
    db.parts = [part("a", "s1", FOR_M3)];
    const home = await loadHome(client(), ME);
    expect(home.blocks).toEqual([]);
    expect(home.forYourCarsLine).toBeNull();
    expect(home.cars[0]).toMatchObject({ count: null, href: "/marketplace?fit=1" });
    expect(ids(home.newest.cards)).toEqual(["a"]);
  });

  it("followed sellers' parts say who, newest first, never more than three in a row (B-1)", async () => {
    db.follows = ["s1", "s2"];
    db.parts = [
      ...Array.from({ length: 6 }, (_, i) => part(`a${i}`, "s1")),
      part("b0", "s2"),
      part("not-followed", "s9"),
      part("b1", "s2"),
    ];
    const home = await loadHome(client(), ME);
    expect(ids(home.followed!.cards)).toEqual(["a0", "a1", "a2", "b0", "a3", "a4", "a5", "b1"]);
    expect(home.followed!.cards.every((card) => card.shown_because === `You follow Seller ${card.seller_id}` && !card.fit)).toBe(true);
    expect(home.followed!.hasMore).toBe(false);
    expect(home.followed!.run.held).toEqual([]);
    // What the followed section took is not in Newly listed.
    expect(ids(home.newest.cards)).toEqual(["not-followed"]);
  });

  it("More for your makes is the makes' parts the car blocks did not take, with their names", async () => {
    db.cars = [M3, SILVIA];
    db.parts = [part("m3", "s1", FOR_M3), part("e46", "s2", ["12"]), part("180sx", "s3", ["40"]), part("other", "s4")];
    const home = await loadHome(client(), ME);
    expect(ids(home.makes!.cards)).toEqual(["e46", "180sx"]);
    expect(home.makes!.names.sort()).toEqual(["BMW", "Nissan"]);
    expect(home.makes!.cards.every((card) => !fitLine(card.fit)?.stated)).toBe(true);
    expect(ids(home.newest.cards)).toEqual(["other"]);
  });

  it("never shows a part that is not for sale", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.parts = [part("sold", "s1", FOR_M3, { status: "sold" }), part("reserved", "s1", FOR_M3, { status: "reserved" }), part("live", "s1", FOR_M3)];
    const home = await loadHome(client(), ME);
    expect(everyPartOn(home)).toEqual(["live"]);
  });
});

describe("Sellers to follow (H-12)", () => {
  it("shows only the suggested members the member's own row security lets them read", async () => {
    db.suggested = {
      data: [
        { id: "s1", for_sale: 3, same_model: true },
        { id: "hidden", for_sale: 9, same_model: false },
        { id: "s2", for_sale: 1, same_model: false },
      ],
      error: null,
    };
    db.profiles = [
      { id: "s2", username: "felix", display_name: "Felix", avatar_url: null },
      { id: "s1", username: "kaito", display_name: "Kaito", avatar_url: null },
    ];
    const home = await loadHome(client(), ME);
    expect(home.sellers.map((seller) => [seller.id, seller.meta])).toEqual([
      ["s1", "Owns your model · 3 parts for sale"],
      ["s2", "1 part for sale"],
    ]);
    expect(db.asked.find((q) => q.kind === "admin-rpc")).toMatchObject({ name: "suggested_sellers", args: { p_viewer: ME } });
  });

  it("is no suggestions, not a failed page, when the function is missing or errors", async () => {
    for (const code of ["PGRST202", "57014"]) {
      db.suggested = { data: null, error: { code, message: "no" } };
      const home = await loadHome(client(), ME);
      expect(home.sellers).toEqual([]);
    }
  });
});

describe("Home's later pages (H-8, B-1)", () => {
  it("Newly listed reads on from the last part, to the end, with nothing twice and nothing of the member's", async () => {
    db.parts = Array.from({ length: 30 }, (_, i) => part(uid(i), i === 14 ? ME : `s${i % 5}`));
    const home = await loadHome(client(), ME);
    const shown = ids(home.newest.cards);
    expect(shown).toHaveLength(HOME_PAGE_SIZE);
    let cursor = home.newest.cursor;
    let hasMore = home.newest.hasMore;
    for (let guard = 0; hasMore && guard < 10; guard += 1) {
      const page = await loadHomeSectionPage(client(), ME, "newest", cursor);
      shown.push(...ids(page.cards));
      cursor = page.cursor;
      hasMore = page.hasMore;
    }
    expect(shown).toEqual(newestFirst(db.parts).filter((p) => p.seller_id !== ME).map((p) => p.id));
    expect(cursor).toBeNull();
  });

  it("a followed seller's later page carries on after the first, in the database's order, saying who", async () => {
    db.follows = ["s1", "s2"];
    db.parts = Array.from({ length: FOLLOWED_BATCH_SIZE + 10 }, (_, i) => part(uid(i), i % 4 === 3 ? "s2" : "s1"));
    const home = await loadHome(client(), ME);
    expect(home.followed!.hasMore).toBe(true);
    const first = [...ids(home.followed!.cards), ...ids(home.followed!.run.held)].sort();
    expect(first).toEqual(newestFirst(db.parts).slice(0, FOLLOWED_BATCH_SIZE).map((p) => p.id).sort());
    let run = 0;
    let last = "";
    for (const card of home.followed!.cards) {
      run = card.seller_id === last ? run + 1 : 1;
      last = card.seller_id ?? "";
      expect(run).toBeLessThanOrEqual(MAX_SELLER_RUN);
    }
    const page = await loadHomeSectionPage(client(), ME, "followed", home.followed!.cursor);
    expect(ids(page.cards)).toEqual(newestFirst(db.parts).slice(FOLLOWED_BATCH_SIZE).map((p) => p.id));
    expect(page.hasMore).toBe(false);
    expect(page.cards.every((card) => card.shown_because?.startsWith("You follow "))).toBe(true);
  });

  it("More for your makes reads each make on from the same place and merges them", async () => {
    db.cars = [M3, SILVIA];
    db.parts = Array.from({ length: 30 }, (_, i) => part(uid(i), "s1", [i % 2 ? "12" : "40"]));
    const home = await loadHome(client(), ME);
    const shown = ids(home.makes!.cards);
    expect(shown).toHaveLength(HOME_PAGE_SIZE);
    let cursor = home.makes!.cursor;
    let hasMore = home.makes!.hasMore;
    for (let guard = 0; hasMore && guard < 10; guard += 1) {
      const page = await loadHomeSectionPage(client(), ME, "makes", cursor);
      shown.push(...ids(page.cards));
      cursor = page.cursor;
      hasMore = page.hasMore;
    }
    expect(shown).toEqual(newestFirst(db.parts).map((p) => p.id));
  });

  it("a position that is not one reads from the top instead of failing", async () => {
    db.parts = [part("a", "s1"), part("b", "s2")];
    const page = await loadHomeSectionPage(client(), ME, "newest", "not-a-position");
    expect(ids(page.cards)).toEqual(["a", "b"]);
  });
});

describe("Home's reads, counted", () => {
  it("asks the database a fixed number of questions for one car, one make and one followed seller", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.sourceCars = [{ id: "donor", make: "BMW", model: "M3" }];
    db.parts = [part("a", "s1", FOR_M3, { source_car_id: "donor" }), part("b", "s2")];
    db.suggested = { data: [{ id: "s2", for_sale: 1, same_model: false }], error: null };
    db.profiles = [{ id: "s2", username: "felix", display_name: "Felix", avatar_url: null }];
    await loadHome(client(), ME);
    const asked = db.asked.map((q) => `${q.kind} ${q.name}${q.args?.p_vehicle ? ` ${q.args.p_vehicle}` : ""}`).sort();
    expect(asked).toEqual(
      [
        "from profiles", // the member, with their main car
        "from cars", // their cars
        "from follows", // who they follow
        "rpc marketplace_page 12-340", // the car's block
        "rpc marketplace_count 12-340", // the car's count
        "from listings", // followed sellers' parts
        "rpc marketplace_page 12", // the make
        "rpc marketplace_page", // newest
        "admin-rpc suggested_sellers",
        "from profiles", // the suggested sellers, under row security
        "from saves", // which of the parts shown are saved
        "from likes", // and liked
        "from listing_fitments", // what the sellers stated
        "from cars", // the cars the parts came off
      ].sort()
    );
  });
});
