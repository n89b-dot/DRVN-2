import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitLine } from "@/lib/marketplace/fitment";
import type { ListingCardData } from "@/components/ui";

/**
 * Home's wall against a small pretend database. It answers the same
 * questions the real one is asked (marketplace_page with the garage or a
 * vehicle, how the fit is known, a kind and a position; the listings table
 * for followed sellers; the counts), so these tests prove what the wall does
 * with the answers: the order of the tiers, who is left out, what a card
 * says, that no part is shown twice and that a later page reads on from the
 * last.
 */

type Part = {
  id: string;
  seller_id: string;
  published_at: string;
  source_car_id: string | null;
  /** The vehicles the seller states this part fits ("12-340|2003", "12-340"). */
  vehicles: string[];
  /** The vehicles the car it came off answers to. */
  source?: string[];
  category?: string;
  subcategory?: string;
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
  /** A question that fails, when this says so. */
  fails: null as null | ((kind: string, name: string, args: Record<string, unknown> | undefined) => boolean),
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
  hydrateListingCards: async (
    _client: unknown,
    rows: { id: string; seller_id: string; source_car_id?: string | null }[],
    sourceCarsRead?: Map<string, { make: string | null; model: string | null }>
  ): Promise<ListingCardData[]> => {
    // As the real one: the cars the parts came off, read with the cards.
    for (const car of db.sourceCars) if (rows.some((row) => row.source_car_id === car.id)) sourceCarsRead?.set(car.id, car);
    return rows.map((row) => ({
      id: row.id,
      title: `Part ${row.id}`,
      price_cents: 1000,
      condition: "used",
      location: null,
      cover_url: null,
      seller_id: row.seller_id,
      seller: { name: `Seller ${row.seller_id}` },
    }));
  },
}));

const { AHEAD_PAGE_SIZE, readKeptCards, readWall, readWallNow, readWallsAhead, wallIdentity, readWallPage: readWallPageOrReset, WALL_PAGE_SIZE } = await import("./reads");

/** Kept parts read again as the action reads them: the wall once, then the parts. */
async function keptFor(params: Params, identity: string, ids: string[]) {
  const wall = await readWallNow(client(), ME, stateFrom(params));
  return wall.identity !== identity ? { reset: true as const } : readKeptCards(client(), ME, wall, ids);
}

/** A page read on for the wall it was drawn as (`identity`); a wall that
 *  is no longer that one fails the test. */
async function readWallPage(...args: Parameters<typeof readWallPageOrReset>) {
  const page = await readWallPageOrReset(...args);
  if ("reset" in page) throw new Error("the wall was to be drawn again");
  return page;
}
const { ALL_PARTS, CAR_COUNT_CAP, HOME_CAR_LIMIT, MAX_SELLER_RUN, parseWallState, unseen } = await import("./rules");
const { CATEGORIES } = await import("@/lib/marketplace/taxonomy");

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

/** The keys a car answers to: its model in its year, and its model. */
const keysOf = (car: Record<string, unknown>) => [`${car.catalog_make_id}-${car.catalog_model_id}|${car.year}`, `${car.catalog_make_id}-${car.catalog_model_id}`];

function answer(kind: string, name: string, args: Record<string, unknown> | undefined, calls: [string, unknown[]][]) {
  if (db.fails?.(kind, name, args)) return { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
  const call = (method: string) => calls.find(([m]) => m === method)?.[1];
  const calledWith = (method: string, column: string) => calls.find(([m, a]) => m === method && a[0] === column)?.[1]?.[1];
  const forSale = newestFirst(db.parts.filter((p) => (p.status ?? "active") === "active"));
  if (kind === "rpc" && (name === "marketplace_page" || name === "marketplace_count")) {
    const via = String(args?.p_fit_via ?? "");
    const answersTo = (p: Part) => (via === "stated" ? p.vehicles : via === "source" ? p.source ?? [] : [...p.vehicles, ...(p.source ?? [])]);
    const vehicle = String(args?.p_vehicle ?? "");
    const key = vehicle && args?.p_vyear ? `${vehicle}|${args.p_vyear}` : vehicle;
    const garage = db.cars.flatMap(keysOf);
    let rows = forSale.filter((p) => p.seller_id !== args?.p_not_seller);
    if (args?.p_category) rows = rows.filter((p) => p.category === args.p_category);
    if (args?.p_subcategory) rows = rows.filter((p) => p.subcategory === args.p_subcategory);
    if (args?.p_fit) rows = rows.filter((p) => answersTo(p).some((k) => garage.includes(k)));
    else if (key) rows = rows.filter((p) => answersTo(p).includes(key));
    if (name === "marketplace_count") return { data: Math.min(rows.length, Number(args?.p_cap ?? Infinity)), error: null };
    rows = after(rows, args?.p_after_created as string, args?.p_after_id as string);
    return { data: rows.slice(0, Number(args?.p_limit)), error: null };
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
  if (name === "listings" && call("in")?.[0] === "id") {
    // The kept parts, read again by id, whatever their state.
    const ids = call("in")?.[1] as string[];
    return { data: db.parts.filter((p) => ids.includes(p.id)).map((p) => ({ ...p, status: p.status ?? "active" })), error: null };
  }
  if (name === "listings") {
    const sellers = call("in")?.[1] as string[];
    const own = call("neq")?.[1] as string;
    const category = calledWith("eq", "category");
    const subcategory = calledWith("eq", "subcategory");
    const position = /published_at\.lt\."([^"]+)",and\(published_at\.eq\."[^"]+",id\.lt\.([^)]+)\)/.exec(String(call("or")?.[0] ?? ""));
    const rows = after(
      forSale.filter(
        (p) => sellers.includes(p.seller_id) && p.seller_id !== own && (!category || p.category === category) && (!subcategory || p.subcategory === subcategory)
      ),
      position?.[1],
      position?.[2]
    );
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
const FOR_M3 = ["12-340|2003"];
const FOR_SILVIA = ["40-900|1999"];

const ids = (cards: { id: string }[]) => cards.map((card) => card.id);

type Params = { whose?: string; cat?: string; sub?: string };
const stateFrom = (params: Params) => (cars: { slug: string }[]) => parseWallState(params, { carSlugs: cars.map((car) => car.slug), categories: CATEGORIES });

/** The whole wall for what is chosen: the first screen, then every later page, as the browser keeps it (nothing twice). */
async function wholeWall(params: Params = {}) {
  const first = await readWall(client(), ME, stateFrom(params));
  const seen = new Set(ids(first.cards));
  const shown = [...first.cards];
  let cursor = first.cursor;
  for (let guard = 0; cursor && guard < 50; guard += 1) {
    const page = await readWallPage(client(), ME, stateFrom(params), cursor, first.identity);
    const fresh = unseen(page.cards, seen);
    for (const card of fresh) seen.add(card.id);
    shown.push(...fresh);
    cursor = page.cursor;
  }
  return { first, shown, cursor };
}

function longestRun(cards: { seller_id?: string | null }[]): number {
  let best = 0;
  let run = 0;
  let last: string | null | undefined = undefined;
  for (const card of cards) {
    run = card.seller_id === last ? run + 1 : 1;
    last = card.seller_id;
    best = Math.max(best, run);
  }
  return best;
}

beforeEach(() => {
  minute = 0;
  Object.assign(db, { parts: [], cars: [], mainCarId: null, follows: [], saved: [], liked: [], fitments: [], sourceCars: [], profiles: [], asked: [], fails: null });
  db.suggested = { data: [], error: null };
});

describe("All parts: yours first, then everything newest first (H-16)", () => {
  it("puts what the seller states fits your cars first, then same model and sellers you follow, then the rest", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.parts = [
      part("newest", "s4"),
      part("followed", "s1"),
      part("source", "s3", [], { source: FOR_M3 }),
      part("mine", ME, FOR_M3),
      part("stated", "s2", FOR_M3),
      part("older", "s5"),
    ];
    const { first, shown, cursor } = await wholeWall();
    expect(ids(shown)).toEqual(["stated", "followed", "source", "newest", "older"]);
    expect(cursor).toBeNull();
    expect(first.cursor).toBeNull();
    expect(first.incomplete).toBe(false);
    expect(first.cards.find((card) => card.id === "followed")?.shown_because).toBe("You follow Seller s1");
  });

  it("a member with no car gets the newest parts, and no fit is asked about (H-11)", async () => {
    db.parts = [part("a", "s1"), part("b", "s2"), part("mine", ME)];
    const { shown } = await wholeWall();
    expect(ids(shown)).toEqual(["a", "b"]);
    expect(db.asked.filter((q) => q.name === "marketplace_page" && (q.args?.p_fit || q.args?.p_vehicle))).toEqual([]);
    expect(db.asked.some((q) => q.name === "listings")).toBe(false);
  });

  it("reads on to the end, a tier at a time, with nothing twice and nothing of the member's", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.parts = Array.from({ length: 90 }, (_, i) =>
      part(uid(i), i % 9 === 4 ? ME : i % 3 === 0 ? "s1" : `s${2 + (i % 4)}`, i % 5 === 0 ? FOR_M3 : [], i % 7 === 0 ? { source: FOR_M3 } : {})
    );
    const { first, shown } = await wholeWall();
    expect(first.cards).toHaveLength(WALL_PAGE_SIZE);
    const all = ids(shown);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(db.parts.filter((p) => p.seller_id !== ME).map((p) => p.id).sort());
    // Every stated part comes before any other: a later tier never jumps ahead.
    const stated = new Set(db.parts.filter((p) => p.seller_id !== ME && p.vehicles.length).map((p) => p.id));
    const order = ids(shown);
    expect(order.slice(0, stated.size).every((id) => stated.has(id))).toBe(true);
  });

  it("marks the parts the member has saved and liked, in one read of each for the page", async () => {
    db.parts = [part("a", "s1"), part("b", "s2"), part("c", "s3")];
    db.saved = ["b"];
    db.liked = ["a", "b"];
    const wall = await readWall(client(), ME, stateFrom({}));
    const card = (id: string) => wall.cards.find((c) => c.id === id);
    expect([card("a")?.viewer_liked, card("b")?.viewer_liked, card("c")?.viewer_liked]).toEqual([true, true, false]);
    expect([card("a")?.viewer_saved, card("b")?.viewer_saved, card("c")?.viewer_saved]).toEqual([false, true, false]);
    expect(db.asked.filter((q) => q.name === "likes")).toHaveLength(1);
  });

  it("never shows a part that is not for sale", async () => {
    db.parts = [part("a", "s1"), part("sold", "s2", [], { status: "sold" })];
    expect(ids((await wholeWall()).shown)).toEqual(["a"]);
  });
});

describe("One car: its own parts, said for it (H-16, H-19)", () => {
  it("what the seller states first, then off the same model, with the count, and the line for that car", async () => {
    db.cars = [SILVIA, M3];
    db.sourceCars = [{ id: "donor", make: "bmw", model: "m3" }];
    db.parts = [
      part("off-one", "s2", [], { source_car_id: "donor", source: FOR_M3 }),
      part("stated", "s1", FOR_M3),
      part("silvia", "s3", FOR_SILVIA),
      part("mine", ME, FOR_M3),
    ];
    db.fitments = [
      { listing_id: "stated", make: "BMW", model: "M3", year_start: 2001, year_end: 2006 },
      { listing_id: "silvia", make: "Nissan", model: "Silvia", year_start: null, year_end: null },
    ];
    const wall = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(wall.plan.car?.id).toBe("car-m3");
    expect(ids(wall.cards)).toEqual(["stated", "off-one"]);
    expect(wall.count).toBe(2);
    const line = (id: string) => fitLine(wall.cards.find((card) => card.id === id)?.fit)?.text;
    expect(line("stated")).toBe("Fits your 2003 BMW M3");
    expect(line("off-one")).toBe("Same model as yours, check it fits");
    // The two reads go out together, with the count.
    const reads = db.asked.filter((q) => q.name === "marketplace_page").map((q) => q.args?.p_fit_via);
    expect(reads).toEqual(["stated", "source"]);
  });

  it("never keeps another car's fit: an M3 without a year is asked for its year, not told the Silvia's fit", async () => {
    db.cars = [SILVIA, { ...M3, year: null }];
    db.parts = [part("both", "s2", ["12-340", ...FOR_SILVIA])];
    db.fitments = [
      { listing_id: "both", make: "Nissan", model: "Silvia", year_start: null, year_end: null },
      { listing_id: "both", make: "BMW", model: "M3", year_start: 2000, year_end: 2005 },
    ];
    const wall = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(ids(wall.cards)).toEqual(["both"]);
    expect(wall.cards[0].fit).toEqual({ kind: "year_needed", car: { make: "BMW", model: "M3", year: null } });
    expect(fitLine(wall.cards[0].fit, { carNamed: true })?.text).toBe("Add your car's year to check");
  });

  it("a part listed for other years says so for this car, never another car's fit", async () => {
    db.cars = [SILVIA, M3];
    db.parts = [part("older", "s2", ["12-340|2003", ...FOR_SILVIA])];
    db.fitments = [
      { listing_id: "older", make: "Nissan", model: "Silvia", year_start: null, year_end: null },
      { listing_id: "older", make: "BMW", model: "M3", year_start: 1990, year_end: 1995 },
    ];
    const wall = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(wall.cards[0].fit).toEqual({ kind: "outside_years", car: { make: "BMW", model: "M3", year: 2003 } });
    expect(fitLine(wall.cards[0].fit, { carNamed: true })?.text).toBe("Listed for other years");
  });

  it("when the fitment rows are not all read, a car's wall claims no fit at all", async () => {
    db.cars = [SILVIA, M3];
    db.parts = [part("stated", "s1", [...FOR_M3, ...FOR_SILVIA])];
    db.fitments = [
      { listing_id: "stated", make: "BMW", model: "M3", year_start: null, year_end: null },
      { listing_id: "stated", make: "Nissan", model: "Silvia", year_start: null, year_end: null },
    ];
    db.fails = (kind, name) => kind === "from" && name === "listing_fitments";
    const wall = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(ids(wall.cards)).toEqual(["stated"]);
    expect(wall.cards[0].fit).toBeNull();
  });

  it("counts no further than the cap, and never the member's own", async () => {
    db.cars = [M3];
    db.parts = Array.from({ length: CAR_COUNT_CAP + 5 }, (_, i) => part(uid(i), i === 3 ? ME : "s1", FOR_M3));
    const wall = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(wall.count).toBe(CAR_COUNT_CAP + 1);
    expect(db.asked.find((q) => q.name === "marketplace_count")?.args).toMatchObject({ p_not_seller: ME, p_cap: CAR_COUNT_CAP + 1 });
  });

  it("a car the catalogue does not know reads no parts and claims nothing", async () => {
    db.cars = [{ ...M3, catalog_make_id: null, catalog_model_id: null }];
    db.parts = [part("a", "s1", FOR_M3)];
    const wall = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(wall.plan.unmatched).toBe(true);
    expect(wall.cards).toEqual([]);
    expect(wall.count).toBeNull();
    expect(db.asked.some((q) => q.name === "marketplace_page" || q.name === "marketplace_count")).toBe(false);
  });

  it("a car that is not the member's is all parts", async () => {
    db.cars = [M3];
    db.parts = [part("a", "s1")];
    const wall = await readWall(client(), ME, stateFrom({ whose: "car:someone-elses" }));
    expect(wall.state.whose).toBe("all");
    expect(ids(wall.cards)).toEqual(["a"]);
  });
});

describe("Following (H-16, H-21, B-1)", () => {
  it("only followed sellers' parts, newest first, never more than three in a row, saying who", async () => {
    db.follows = ["s1", "s2"];
    db.parts = [
      // Four from one seller, then two from another: a fourth in a row waits.
      ...Array.from({ length: 42 }, (_, i) => part(uid(i), i % 6 >= 4 ? "s2" : "s1")),
      part("stranger", "s9"),
    ];
    const { first, shown } = await wholeWall({ whose: "following" });
    expect(ids(shown).sort()).toEqual(db.parts.filter((p) => p.seller_id !== "s9").map((p) => p.id).sort());
    expect(longestRun(first.cards)).toBeLessThanOrEqual(MAX_SELLER_RUN);
    expect(longestRun(shown)).toBeLessThanOrEqual(MAX_SELLER_RUN);
    expect(shown.every((card) => card.shown_because?.startsWith("You follow "))).toBe(true);
  });

  it("follows nobody: sellers to follow, and the listings table is not read", async () => {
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
    const wall = await readWall(client(), ME, stateFrom({ whose: "following" }));
    expect(wall.followCount).toBe(0);
    expect(wall.cards).toEqual([]);
    // Only the members the member's own row security lets them read.
    expect(wall.sellers.map((seller) => [seller.id, seller.meta])).toEqual([
      ["s1", "Owns your model"],
      ["s2", null],
    ]);
    expect(db.asked.some((q) => q.name === "listings")).toBe(false);
  });

  it("no suggestions, not a failed page, when the function is missing or errors", async () => {
    for (const code of ["PGRST202", "57014"]) {
      db.suggested = { data: null, error: { code, message: "no" } };
      expect((await readWall(client(), ME, stateFrom({ whose: "following" }))).sellers).toEqual([]);
    }
  });
});

describe("A kind narrows every read (H-15)", () => {
  it("asks every stream for the kind and which exactly", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.parts = [
      part("intake", "s2", FOR_M3, { category: "performance", subcategory: "intake" }),
      part("turbo", "s1", [], { category: "performance", subcategory: "turbo" }),
      part("intake-2", "s1", [], { category: "performance", subcategory: "intake" }),
      part("rims", "s3", FOR_M3, { category: "wheels" }),
    ];
    expect(ids((await wholeWall({ cat: "performance" })).shown)).toEqual(["intake", "turbo", "intake-2"]);
    expect(ids((await wholeWall({ cat: "performance", sub: "intake" })).shown)).toEqual(["intake", "intake-2"]);
    const pages = db.asked.filter((q) => q.name === "marketplace_page");
    expect(pages.every((q) => q.args?.p_category === "performance")).toBe(true);
  });
});

describe("When a read fails (RR-11)", () => {
  it("a tier that fails on the first screen is left out, and the wall does not say that is everything", async () => {
    db.cars = [M3];
    db.parts = [part("stated", "s2", FOR_M3), part("newest", "s4")];
    db.fails = (_kind, name, args) => name === "marketplace_page" && args?.p_fit_via === "stated";
    const wall = await readWall(client(), ME, stateFrom({}));
    expect(wall.incomplete).toBe(true);
    expect(ids(wall.cards)).toContain("newest");
  });

  it("without the newest parts there is no wall: the page fails", async () => {
    db.parts = [part("a", "s1")];
    db.fails = (_kind, name, args) => name === "marketplace_page" && !args?.p_fit;
    await expect(readWall(client(), ME, stateFrom({}))).rejects.toThrow();
  });

  it("a later page that fails throws, so the wall can offer to try again", async () => {
    db.parts = Array.from({ length: 40 }, (_, i) => part(uid(i), "s1"));
    const first = await readWall(client(), ME, stateFrom({}));
    db.fails = (_kind, name) => name === "marketplace_page";
    await expect(readWallPage(client(), ME, stateFrom({}), first.cursor!, first.identity)).rejects.toThrow();
  });

  it("unfollowing between pages carries on at the next tier, never ending early", async () => {
    db.follows = ["s1"];
    db.parts = [...Array.from({ length: 30 }, (_, i) => part(uid(i), "s1")), ...Array.from({ length: 10 }, (_, i) => part(`other-${i}`, "s2"))];
    const first = await readWall(client(), ME, stateFrom({}));
    expect(first.cursor).not.toBeNull();
    db.follows = [];
    const seen = new Set(ids(first.cards));
    let cursor = first.cursor;
    for (let guard = 0; cursor && guard < 20; guard += 1) {
      const page = await readWallPage(client(), ME, stateFrom({}), cursor, first.identity);
      for (const card of page.cards) seen.add(card.id);
      cursor = page.cursor;
    }
    expect(Array.from({ length: 10 }, (_, i) => `other-${i}`).every((id) => seen.has(id))).toBe(true);
  });

  it("following someone between pages keeps the place in the tier the page was in", async () => {
    db.cars = [M3];
    db.parts = [...Array.from({ length: 30 }, (_, i) => part(uid(i), "s3", [], { source: FOR_M3 })), part("late", "s9"), part("last", "s2")];
    const first = await readWall(client(), ME, stateFrom({}));
    db.follows = ["s9"];
    const page = await readWallPage(client(), ME, stateFrom({}), first.cursor!, first.identity);
    // The same-model parts go on from where they stopped, with the newly
    // followed seller's part merged in; only then the newest tier, whose
    // repeats the browser drops.
    expect(ids(first.cards).at(-1)).toBe(uid(23));
    const near = ids(page.cards).slice(0, 7);
    expect(near.filter((id) => id !== "late")).toEqual([24, 25, 26, 27, 28, 29].map(uid));
    expect(near).toContain("late");
  });

  it("a position that is not one ends the wall instead of failing", async () => {
    db.parts = [part("a", "s1")];
    for (const bad of ["not-a-position", "", "x".repeat(700), Buffer.from('{"t":9,"p":[],"r":[null,0]}').toString("base64url"), Buffer.from('{"t":"near","p":["x"],"r":[null,0]}').toString("base64url"), Buffer.from('{"t":"elsewhere","p":{},"r":[null,0]}').toString("base64url")]) {
      expect(await readWallPage(client(), ME, stateFrom({}), bad, "a".repeat(64))).toEqual({ cards: [], cursor: null, incomplete: false });
    }
  });
});

describe("A wall is the one it was drawn as (night review, 6 and 7)", () => {
  const S15_AS_M3_SLUG = { ...SILVIA, slug: "m3" };

  it("a page for a car that was removed is not read on as every car's: the wall is drawn again", async () => {
    db.cars = [M3, SILVIA];
    db.parts = Array.from({ length: 40 }, (_, i) => part(uid(i), "s1", FOR_M3));
    const first = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(first.cursor).not.toBeNull();
    db.cars = [SILVIA];
    const asked = db.asked.length;
    expect(await readWallPageOrReset(client(), ME, stateFrom({ whose: "car:m3" }), first.cursor!, first.identity)).toEqual({ reset: true });
    // Nothing of the wall itself was read: only who they are and what they drive.
    expect(db.asked.slice(asked).some((q) => q.name === "marketplace_page")).toBe(false);
  });

  it("the same id and name with another year or catalogue match is another wall", async () => {
    db.cars = [M3];
    const first = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    for (const changed of [{ ...M3, year: 2004 }, { ...M3, catalog_model_id: 341 }, S15_AS_M3_SLUG]) {
      db.cars = [changed];
      expect(await readWallPageOrReset(client(), ME, stateFrom({ whose: "car:m3" }), first.cursor ?? "x", first.identity)).toEqual(
        first.cursor ? { reset: true } : { cards: [], cursor: null, incomplete: false }
      );
      expect((await readWall(client(), ME, stateFrom({ whose: "car:m3" }))).identity).not.toBe(first.identity);
    }
  });

  it("every car's wall changes with the garage's order, which decides whose fit a card shows", async () => {
    db.cars = [M3, SILVIA];
    const before = (await readWall(client(), ME, stateFrom({}))).identity;
    db.mainCarId = M3.id;
    const after = (await readWall(client(), ME, stateFrom({}))).identity;
    expect(after).not.toBe(before);
    expect(before).toMatch(/^[0-9a-f]{64}$/);
  });

  it("a kept part says only what its listing says now: a fit the seller removed is gone", async () => {
    db.cars = [M3];
    db.parts = [part("kept", "s1", FOR_M3)];
    db.fitments = [{ listing_id: "kept", make: "BMW", model: "M3", year_start: 2001, year_end: 2006 }];
    const { identity } = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    const now = await keptFor({ whose: "car:m3" }, identity, ["kept"]);
    expect("cards" in now && fitLine(now.cards[0].fit, { carNamed: true })?.text).toBe("Fits");
    db.fitments = [];
    const later = await keptFor({ whose: "car:m3" }, identity, ["kept"]);
    expect("cards" in later && later.cards[0].fit).toBeNull();
  });

  it("a kept part sold or gone says so; a wall that changed is drawn again", async () => {
    db.cars = [M3];
    db.parts = [part("sold", "s1", [], { status: "sold" })];
    const { identity } = await readWall(client(), ME, stateFrom({ whose: "car:m3" }));
    expect(await keptFor({ whose: "car:m3" }, identity, ["sold", "gone"])).toEqual({
      cards: [expect.objectContaining({ id: "sold", status_flag: "sold", fit: null })],
      gone: ["gone"],
    });
    db.cars = [];
    expect(await keptFor({ whose: "car:m3" }, identity, ["sold"])).toEqual({ reset: true });
  });

  it("on Following a kept part says who, never fit", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.parts = [part("kept", "s1", FOR_M3)];
    db.fitments = [{ listing_id: "kept", make: "BMW", model: "M3", year_start: null, year_end: null }];
    const { identity } = await readWall(client(), ME, stateFrom({ whose: "following" }));
    const now = await keptFor({ whose: "following" }, identity, ["kept"]);
    expect("cards" in now && now.cards[0]).toEqual(expect.objectContaining({ fit: null, shown_because: "You follow Seller s1", tier: "followed" }));
    // Unfollowed elsewhere since: they are not said to be followed, and this
    // wall would not have the part (review of round two, finding 12).
    db.follows = ["s2"];
    const later = await keptFor({ whose: "following" }, identity, ["kept"]);
    expect("cards" in later && later.cards[0].shown_because).toBeUndefined();
    expect("cards" in later && [later.cards[0].tier, later.cards[0].fit]).toEqual([undefined, null]);
  });

  it("a kept part says the tier it was read in, on every wall, while nothing changes (review of round two, 12)", async () => {
    db.follows = ["followed"];
    db.sourceCars = [{ id: "donor", make: "bmw", model: "m3" }];
    db.parts = [
      part("stated", "s1", ["12-340", ...FOR_M3], { category: "engine" }),
      part("ranged", "s1", ["12-340"], { category: "engine" }),
      part("off-one", "s2", [], { source_car_id: "donor", source: ["12-340", ...FOR_M3], category: "engine" }),
      part("theirs", "followed", [], { category: "engine" }),
      part("rest", "s3", [], { category: "brakes" }),
    ];
    db.fitments = [
      { listing_id: "stated", make: "BMW", model: "M3", year_start: null, year_end: null },
      { listing_id: "ranged", make: "BMW", model: "M3", year_start: 1990, year_end: 1995 },
    ];
    for (const car of [M3, { ...M3, year: null }]) {
      db.cars = [SILVIA, car];
      for (const params of [{}, { cat: "engine" }, { whose: "car:m3" }, { whose: "following" }]) {
        const wall = await readWall(client(), ME, stateFrom(params));
        // The pretend garage reads a part stated for some years as fitting any; the real one does not.
        const read = wall.cards.filter((card) => !(card.id === "ranged" && params.whose === undefined));
        expect(read.length).toBeGreaterThan(0);
        const now = await keptFor(params, wall.identity, ids(read));
        const tiers = "cards" in now ? Object.fromEntries(now.cards.map((card) => [card.id, card.tier])) : null;
        expect(tiers).toEqual(Object.fromEntries(read.map((card) => [card.id, card.tier])));
      }
    }
  });

  it("a kept part the wall would no longer have stands in no tier (review of round two, 12)", async () => {
    db.cars = [M3];
    db.parts = [part("kept", "s1", FOR_M3, { category: "engine" })];
    db.fitments = [{ listing_id: "kept", make: "BMW", model: "M3", year_start: null, year_end: null }];
    const tierOf = async (params: Params) => {
      const { identity } = await readWall(client(), ME, stateFrom(params));
      const now = await keptFor(params, identity, ["kept"]);
      return "cards" in now ? (now.cards[0].tier ?? null) : "reset";
    };
    expect(await tierOf({ whose: "car:m3" })).toBe("stated");
    // The seller removed the one fitment that matched.
    db.fitments = [];
    expect(await tierOf({ whose: "car:m3" })).toBeNull();
    expect(await tierOf({})).toBe("newest");
    // Listed under another kind since.
    db.parts[0].category = "brakes";
    expect(await tierOf({ cat: "engine" })).toBeNull();
    // Its fitment not all read: nothing says where it stands.
    db.fails = (_kind, name) => name === "listing_fitments";
    expect(await tierOf({})).toBeNull();
  });
});

describe("The wall's reads, counted", () => {
  it("asks a fixed number of questions for a page, whatever is on it", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.sourceCars = [{ id: "donor", make: "BMW", model: "M3" }];
    db.parts = [part("a", "s1", FOR_M3, { source_car_id: "donor" }), part("b", "s2")];
    await readWall(client(), ME, stateFrom({}));
    const asked = db.asked.map((q) => `${q.kind} ${q.name}${q.args?.p_fit_via ? ` ${q.args.p_fit_via}` : ""}`).sort();
    expect(asked).toEqual(
      [
        "from profiles", // the member, with their main car
        "from cars", // their cars
        "from follows", // who they follow
        "rpc marketplace_page stated", // what sellers state fits their cars
        "rpc marketplace_page source", // off the same model
        "from listings", // followed sellers' parts
        "rpc marketplace_page", // newest
        "from saves", // which of the parts shown are saved
        "from likes", // and liked
        "from listing_fitments", // what the sellers stated
        // The cars the parts came off are read with the cards, once (round 9, 34).
      ].sort()
    );
  });
});

describe("The walls the band offers, read ahead (plan: home narrows in place, step 3)", () => {
  const ahead = (drawn: string | null = null, signal?: AbortSignal) => readWallsAhead(client(), ME, { drawn, signal });
  const pages = () => db.asked.filter((q) => q.name === "marketplace_page");

  it("all parts, every car on the band and Following, each wall's first cards as its own page draws them", async () => {
    db.cars = [SILVIA, M3];
    db.follows = ["s1"];
    db.sourceCars = [{ id: "donor", make: "BMW", model: "M3" }];
    db.parts = [part("stated", "s1", FOR_M3), part("off-one", "s2", [], { source_car_id: "donor", source: FOR_M3 }), part("silvia", "s3", FOR_SILVIA), part("mine", ME, FOR_M3), part("other", "s4")];
    db.fitments = [
      { listing_id: "stated", make: "BMW", model: "M3", year_start: 2001, year_end: 2006 },
      { listing_id: "silvia", make: "Nissan", model: "Silvia", year_start: null, year_end: null },
    ];
    const { walls, garage } = await ahead();
    expect(walls.map((wall) => wall.href).sort()).toEqual(["/home", "/home?whose=car%3Am3", "/home?whose=car%3As15", "/home?whose=following"].sort());
    expect(garage).toBe(wallIdentity(ME, ALL_PARTS, (await readWall(client(), ME, stateFrom({}))).cars));
    for (const wall of walls) {
      const own = await readWall(client(), ME, stateFrom(Object.fromEntries(new URL(wall.href, "https://x").searchParams)));
      const said = (cards: typeof own.cards) => cards.map(({ id, fit, shown_because, tier, seller_run, listed_at, category }) => ({ id, fit, shown_because, tier, seller_run, listed_at, category }));
      expect(said(wall.cards), wall.href).toEqual(said(own.cards));
      expect(wall.complete).toBe(true);
    }
  });

  it("every car on the band, not the first two, and at most eight walls", async () => {
    db.cars = Array.from({ length: HOME_CAR_LIMIT }, (_, i) => ({ ...M3, id: `car-${i}`, slug: `car-${i}`, year: 1990 + i }));
    db.follows = ["s1"];
    db.parts = [part("a", "s1")];
    const { walls } = await ahead();
    expect(walls).toHaveLength(HOME_CAR_LIMIT + 2);
    expect(walls.length).toBeLessThanOrEqual(8);
  });

  it("the wall already drawn is left out: The displayed All parts page is reused", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    const { walls } = await ahead("all");
    expect(walls.map((wall) => wall.href)).toEqual(["/home?whose=car%3Am3", "/home?whose=following"]);
    expect(pages().some((q) => q.args?.p_fit)).toBe(false);
    expect((await ahead("car:m3")).walls.map((wall) => wall.href)).toEqual(["/home", "/home?whose=following"]);
  });

  it("Two identical cars share a vehicle read while keeping separate walls", async () => {
    db.cars = [M3, { ...M3, id: "car-m3-b", slug: "m3-b" }];
    db.parts = [part("stated", "s1", FOR_M3)];
    db.fitments = [{ listing_id: "stated", make: "BMW", model: "M3", year_start: 2001, year_end: 2006 }];
    const { walls } = await ahead("all");
    expect(walls.map((wall) => [wall.href, ids(wall.cards)]).sort()).toEqual([["/home?whose=car%3Am3", ["stated"]], ["/home?whose=car%3Am3-b", ["stated"]]]);
    expect(pages()).toHaveLength(2);
  });

  it("Following and All parts share card filling without sharing their reason lines", async () => {
    db.cars = [M3];
    db.follows = ["s1"];
    db.parts = [part("stated", "s1", FOR_M3)];
    db.fitments = [{ listing_id: "stated", make: "BMW", model: "M3", year_start: 2001, year_end: 2006 }];
    const { walls } = await ahead();
    const on = (href: string) => walls.find((wall) => wall.href === href)!.cards[0];
    expect(fitLine(on("/home").fit)?.text).toBe("Fits your 2003 BMW M3");
    expect([on("/home?whose=following").fit, on("/home?whose=following").shown_because]).toEqual([null, "You follow Seller s1"]);
    for (const name of ["saves", "likes", "listing_fitments", "follows", "profiles"]) expect(db.asked.filter((q) => q.name === name), name).toHaveLength(1);
  });

  it("twelve cards a wall, reading no further than that needs", async () => {
    db.cars = [M3];
    db.parts = Array.from({ length: 40 }, (_, i) => part(uid(i), `s${i}`, FOR_M3));
    const { walls } = await ahead();
    expect(walls.map((wall) => wall.cards.length)).toEqual([AHEAD_PAGE_SIZE, AHEAD_PAGE_SIZE]);
    expect(Math.max(...pages().map((q) => Number(q.args?.p_limit)))).toBe(AHEAD_PAGE_SIZE * 2 + 1);
  });

  it("a wall that cannot be read is left out, and one read in part says so", async () => {
    db.cars = [M3];
    db.parts = [part("a", "s1")];
    db.fails = (_kind, name, args) => name === "marketplace_page" && !args?.p_fit_via;
    expect((await ahead()).walls.map((wall) => wall.href)).toEqual(["/home?whose=car%3Am3"]);
    db.fails = (_kind, name, args) => name === "marketplace_page" && args?.p_fit === true && args?.p_fit_via === "stated";
    expect((await ahead()).walls.map((wall) => [wall.href, wall.complete])).toEqual([["/home", false], ["/home?whose=car%3Am3", true]]);
    // Fit not read: no card says anything about it, and no wall is whole.
    db.fails = (_kind, name) => name === "listing_fitments";
    expect((await ahead()).walls.every((wall) => !wall.complete)).toBe(true);
  });

  it("a request given up (a tap) reads no further walls and fills no cards", async () => {
    db.cars = [SILVIA, M3];
    db.follows = ["s1"];
    db.parts = [part("a", "s1", FOR_M3)];
    const control = new AbortController();
    control.abort();
    expect((await ahead(null, control.signal)).walls).toEqual([]);
    expect(pages()).toHaveLength(0);
    expect(db.asked.some((q) => q.name === "listing_fitments")).toBe(false);
  });
});
