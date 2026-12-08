import { describe, expect, it } from "vitest";

import {
  arrangeBySeller,
  byNewest,
  carCountLabel,
  carMarketplaceHref,
  carVehicle,
  emptySellerRun,
  fillWithoutRepeats,
  followLine,
  forYourCarsLine,
  homeFitEvidence,
  homePlan,
  MAX_SELLER_RUN,
  mergeNewest,
  NEWEST_HREF,
  notOwn,
  SELLER_HOLD_LIMIT,
  unseen,
  type SellerRun,
} from "./rules";

type Part = { id: string; seller_id: string };

/** "aaab" → four parts, three from seller a then one from seller b. */
function parts(sellers: string, from = 0): Part[] {
  return [...sellers].map((seller, i) => ({ id: `p${String(from + i).padStart(3, "0")}`, seller_id: seller }));
}

const sellersOf = (list: Part[]) => list.map((p) => p.seller_id).join("");

function longestRun(list: Part[]): number {
  let best = 0;
  let run = 0;
  let last: string | null = null;
  for (const part of list) {
    run = part.seller_id === last ? run + 1 : 1;
    last = part.seller_id;
    best = Math.max(best, run);
  }
  return best;
}

/** The whole list in one go, the end of the list included. */
function arrangeAll(list: Part[]): Part[] {
  return arrangeBySeller(emptySellerRun<Part>(), list, { final: true }).placed;
}

/** The same list read a page at a time, the way "Show more" reads it. */
function arrangePaged(list: Part[], pageSize: number): { pages: Part[][]; all: Part[] } {
  let state: SellerRun<Part> = emptySellerRun<Part>();
  const pages: Part[][] = [];
  for (let at = 0; at < list.length || at === 0; at += pageSize) {
    const final = at + pageSize >= list.length;
    const step = arrangeBySeller(state, list.slice(at, at + pageSize), { final });
    state = step.state;
    pages.push(step.placed);
    if (final) break;
  }
  return { pages, all: pages.flat() };
}

describe("Home: which sections a member gets (H-8, H-11)", () => {
  it("a member with a car who follows somebody is asked for all four", () => {
    expect(homePlan({ carCount: 2, followCount: 3 })).toEqual({
      forYourCars: true,
      fromSellers: true,
      moreForMakes: true,
      newlyListed: true,
      askWhatYouDrive: false,
    });
  });

  it("a member with no car gets Newly listed and the line that offers add-a-car", () => {
    const plan = homePlan({ carCount: 0, followCount: 0 });
    expect(plan.forYourCars).toBe(false);
    expect(plan.moreForMakes).toBe(false);
    expect(plan.newlyListed).toBe(true);
    expect(plan.askWhatYouDrive).toBe(true);
  });

  it("a member with no car who follows a seller still gets that seller's parts", () => {
    const plan = homePlan({ carCount: 0, followCount: 1 });
    expect(plan.fromSellers).toBe(true);
    expect(plan.askWhatYouDrive).toBe(true);
  });

  it("a member who follows nobody has no From sellers you follow, and is not asked to add a car they have", () => {
    const plan = homePlan({ carCount: 1, followCount: 0 });
    expect(plan.fromSellers).toBe(false);
    expect(plan.forYourCars).toBe(true);
    expect(plan.askWhatYouDrive).toBe(false);
  });

  it("the line under For your cars says which of the two it is (H-10)", () => {
    expect(forYourCarsLine(4)).toBe("That's everything for your cars right now");
    expect(forYourCarsLine(0)).toBe("Nothing is listed for your cars yet");
  });
});

describe("Home: what a card says, by kind of evidence (H-9, FT-1 to FT-4)", () => {
  const m3 = { make: "BMW", model: "M3", year: 2003 };

  it("says Fits your {car} only for a seller-stated fit that covers the car", () => {
    expect(homeFitEvidence("seller_stated", m3)).toMatchObject({ kind: "seller_stated", label: "Fits your 2003 BMW M3" });
  });

  it("a part off the same model says it came off that model, and is never called a fit", () => {
    const evidence = homeFitEvidence("source_model", m3);
    expect(evidence).toMatchObject({ kind: "source_model", label: "Came off a BMW M3" });
    expect(evidence?.label).not.toMatch(/fit/i);
  });

  it("no kind but seller_stated ever says Fits", () => {
    for (const kind of ["source_model", "year_needed", "outside_years", "unknown"] as const) {
      expect(homeFitEvidence(kind, m3)?.label ?? "").not.toMatch(/^Fits/);
    }
  });

  it("the two year kinds keep the shared vocabulary's words and name the car", () => {
    expect(homeFitEvidence("year_needed", { make: "BMW", model: "M3", year: null })?.label).toBe("Vehicle year needed · BMW M3");
    expect(homeFitEvidence("outside_years", m3)?.label).toBe("Outside the seller's stated years · BMW M3");
  });

  it("no evidence, no line: nothing is said from a shared make alone (FT-4)", () => {
    expect(homeFitEvidence("unknown", m3)).toBeNull();
    expect(homeFitEvidence(null, m3)).toBeNull();
    expect(homeFitEvidence("seller_stated", null)).toBeNull();
    expect(homeFitEvidence("seller_stated", { make: "BMW", model: null })).toBeNull();
    expect(homeFitEvidence("source_model", { make: "BMW", model: null })).toBeNull();
  });

  it("a car with no year is still named, without one", () => {
    expect(homeFitEvidence("seller_stated", { make: "BMW", model: "M3", year: null })?.label).toBe("Fits your BMW M3");
  });

  it("a followed seller's part says who", () => {
    expect(followLine("Kaito")).toBe("You follow Kaito");
    expect(followLine("  ")).toBe("From a seller you follow");
    expect(followLine(null)).toBe("From a seller you follow");
  });
});

describe("Home: where See all goes (D-10)", () => {
  it("a car opens the Marketplace on that car and its year", () => {
    const car = { catalog_make_id: 12, catalog_model_id: 340, year: 2003 };
    expect(carVehicle(car)).toEqual({ vehicle: "12-340", vyear: "2003" });
    expect(carMarketplaceHref(car)).toBe("/marketplace?vehicle=12-340&vyear=2003");
  });

  it("a car with no year filters on the model alone", () => {
    expect(carMarketplaceHref({ catalog_make_id: 12, catalog_model_id: 340, year: null })).toBe("/marketplace?vehicle=12-340");
  });

  it("a car the catalogue does not know has no block, and its row opens the garage filter", () => {
    const car = { catalog_make_id: null, catalog_model_id: null, year: 1994 };
    expect(carVehicle(car)).toBeNull();
    expect(carMarketplaceHref(car)).toBe("/marketplace?fit=1");
  });

  it("Newly listed opens the Marketplace sorted newest", () => {
    expect(NEWEST_HREF).toBe("/marketplace?sort=newest");
  });

  it("a car's row says how many parts are listed for it", () => {
    expect(carCountLabel(0)).toBe("No parts listed yet");
    expect(carCountLabel(1)).toBe("1 part listed");
    expect(carCountLabel(12)).toBe("12 parts listed");
    expect(carCountLabel(100)).toBe("99+ parts listed");
    expect(carCountLabel(null)).toBeNull();
  });
});

describe("Home: no part twice on the first screen (H-8)", () => {
  const p = (id: string) => ({ id });

  it("a part in an earlier section is left out of every later one", () => {
    const [cars, sellers, makes, newest] = fillWithoutRepeats([
      { rows: [p("a"), p("b")], size: 6 },
      { rows: [p("b"), p("c")], size: 6 },
      { rows: [p("a"), p("c"), p("d")], size: 6 },
      { rows: [p("d"), p("e"), p("a")], size: 6 },
    ]);
    expect(cars.rows.map((x) => x.id)).toEqual(["a", "b"]);
    expect(sellers.rows.map((x) => x.id)).toEqual(["c"]);
    expect(makes.rows.map((x) => x.id)).toEqual(["d"]);
    expect(newest.rows.map((x) => x.id)).toEqual(["e"]);
  });

  it("two cars of one model do not show the same part twice", () => {
    const [first, second] = fillWithoutRepeats([
      { rows: [p("a"), p("b")], size: 6 },
      { rows: [p("a"), p("b")], size: 6 },
    ]);
    expect(first.rows).toHaveLength(2);
    expect(second).toEqual({ rows: [], more: false });
  });

  it("a section fills from further down its own list when its first parts are taken", () => {
    const [first, second] = fillWithoutRepeats([
      { rows: [p("a"), p("b"), p("c")], size: 2 },
      { rows: [p("a"), p("b"), p("c"), p("d"), p("e")], size: 2 },
    ]);
    expect(first).toEqual({ rows: [p("a"), p("b")], more: true });
    expect(second).toEqual({ rows: [p("c"), p("d")], more: true });
  });

  it("a part the section holds twice is one part, and no more is promised than there is", () => {
    const [only] = fillWithoutRepeats([{ rows: [p("a"), p("a"), p("b")], size: 2 }]);
    expect(only).toEqual({ rows: [p("a"), p("b")], more: false });
  });

  it("a later page drops what the page already shows, and its own doubles", () => {
    expect(unseen([p("a"), p("x"), p("x"), p("y")], new Set(["a"])).map((x) => x.id)).toEqual(["x", "y"]);
  });

  it("a member's own parts are left out (H-9)", () => {
    const rows = [{ id: "a", seller_id: "me" }, { id: "b", seller_id: "them" }, { id: "c", seller_id: null }];
    expect(notOwn(rows, "me").map((x) => x.id)).toEqual(["b", "c"]);
  });
});

describe("Home: at most three in a row from one seller (H-8, B-1)", () => {
  it("leaves a list alone when nobody has four in a row", () => {
    const list = parts("aaabbbacab");
    expect(arrangeAll(list)).toEqual(list);
  });

  it("a fourth in a row waits for the next seller's part", () => {
    expect(sellersOf(arrangeAll(parts("aaaaab")))).toBe("aaabaa");
  });

  it("waiting parts keep their own order and go three at a time", () => {
    const arranged = arrangeAll(parts("aaaaaaaabc"));
    expect(sellersOf(arranged)).toBe("aaabaaacaa");
    const a = arranged.filter((x) => x.seller_id === "a").map((x) => x.id);
    expect(a).toEqual([...a].sort());
  });

  it("never more than three in a row while other sellers keep listing", () => {
    const list = parts("aaaaaaabaaaaacbbbbbbabababaaaaaaccccccca");
    const arranged = arrangeAll(list.slice(0, -1).concat(parts("b", 900)));
    expect(longestRun(arranged)).toBeLessThanOrEqual(MAX_SELLER_RUN);
  });

  it("keeps every part exactly once", () => {
    const list = parts("aaaaaaaaaaaaaaaaaaaaabbbbbbbbbaaaac");
    const arranged = arrangeAll(list);
    expect(arranged.map((x) => x.id).sort()).toEqual(list.map((x) => x.id).sort());
  });

  it("a member who follows one seller sees all of that seller's parts, in order", () => {
    const list = parts("a".repeat(30));
    expect(arrangeAll(list)).toEqual(list);
  });

  it("holds back at most twelve: a longer run with nobody between is shown as a run", () => {
    const list = parts("a".repeat(30));
    const { placed, state } = arrangeBySeller(emptySellerRun<Part>(), list);
    expect(state.held).toHaveLength(SELLER_HOLD_LIMIT);
    expect(placed).toEqual(list.slice(0, 30 - SELLER_HOLD_LIMIT));
  });

  it("gives the same order a page at a time as in one go, whatever the page size", () => {
    const list = parts("aaaaaaabaaaaacbbbbbbabababaaaaaacccccccaaaaaaaaaaaaaaaaaaaaab");
    const whole = arrangeAll(list);
    for (const pageSize of [1, 2, 5, 12, 24, 100]) {
      expect(arrangePaged(list, pageSize).all).toEqual(whole);
    }
  });

  it("a later page only adds: nothing already on the page moves", () => {
    const list = parts("aaaaaaabaaaaacbbbbbbabababaaaaaaccccccc");
    const { pages } = arrangePaged(list, 12);
    const whole = arrangeAll(list);
    let shown: Part[] = [];
    for (const page of pages) {
      shown = [...shown, ...page];
      expect(whole.slice(0, shown.length)).toEqual(shown);
    }
    expect(shown).toEqual(whole);
  });

  it("a part with no seller on it is its own run", () => {
    const list = [1, 2, 3, 4, 5].map((n) => ({ id: `n${n}`, seller_id: null }));
    expect(arrangeBySeller(emptySellerRun<(typeof list)[number]>(), list, { final: true }).placed).toEqual(list);
  });
});

describe("Home: newest first across several reads (More for your makes)", () => {
  const row = (id: string, at: string) => ({ id, published_at: at });

  it("orders by when a part went on sale, then by id, newest first", () => {
    const rows = [row("b", "2026-12-01T10:00:00+00:00"), row("c", "2026-12-02T10:00:00+00:00"), row("a", "2026-12-01T10:00:00+00:00")];
    expect([...rows].sort(byNewest).map((r) => r.id)).toEqual(["c", "b", "a"]);
  });

  it("tells apart two parts listed in the same millisecond", () => {
    const rows = [row("a", "2026-12-01T10:00:00.123456+00:00"), row("b", "2026-12-01T10:00:00.123999+00:00")];
    expect([...rows].sort(byNewest).map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("merges the reads into one page, a part in two of them once", () => {
    const bmw = [row("1", "2026-12-05T00:00:00+00:00"), row("3", "2026-12-03T00:00:00+00:00"), row("5", "2026-12-01T00:00:00+00:00")];
    const toyota = [row("2", "2026-12-04T00:00:00+00:00"), row("3", "2026-12-03T00:00:00+00:00"), row("4", "2026-12-02T00:00:00+00:00")];
    const page = mergeNewest([bmw, toyota], 3);
    expect(page.rows.map((r) => r.id)).toEqual(["1", "2", "3"]);
    expect(page.hasMore).toBe(true);
    expect(page.last?.id).toBe("3");
  });

  it("says there is no more when the reads are spent", () => {
    const page = mergeNewest([[row("1", "2026-12-05T00:00:00+00:00")], []], 3);
    expect(page.rows).toHaveLength(1);
    expect(page.hasMore).toBe(false);
    expect(mergeNewest([[], []], 3)).toEqual({ rows: [], hasMore: false, last: null });
  });
});
