import { describe, expect, it } from "vitest";

import {
  kindLit,
  unlitParts,
  withKindsOf,
  previewSentence,
  previewFrom,
  arrangePreview,
  narrowsWithin,
  PREVIEW_FRESH_MS,
  PREVIEW_MOST,
  type WallCard,
  arrangeBySeller,
  byNewest,
  ALL_PARTS,
  carMarketplaceHref,
  carVehicle,
  chosenCar,
  emptySellerRun,
  followLine,
  historyMode,
  KIND_SHORT,
  kindWord,
  MAX_SELLER_RUN,
  mergeNewest,
  notOwn,
  parseWallState,
  SELLER_HOLD_LIMIT,
  unseen,
  wallEnd,
  wallHref,
  wallSentence,
  type SaidPiece,
  type SellerRun,
  type WallState,
} from "./rules";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";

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

describe("Home: what a card says (H-9)", () => {
  it("a followed seller's part says who", () => {
    expect(followLine("Kaito")).toBe("You follow Kaito");
    expect(followLine("  ")).toBe("From a seller you follow");
    expect(followLine(null)).toBe("From a seller you follow");
  });
});

describe("Home: a car on the Marketplace (D-10)", () => {
  it("a car opens the Marketplace on that car and its year", () => {
    const car = { catalog_make_id: 12, catalog_model_id: 340, year: 2003 };
    expect(carVehicle(car)).toEqual({ vehicle: "12-340", vyear: "2003" });
    expect(carMarketplaceHref(car)).toBe("/marketplace?vehicle=12-340&vyear=2003");
  });

  it("a car with no year filters on the model alone", () => {
    expect(carMarketplaceHref({ catalog_make_id: 12, catalog_model_id: 340, year: null })).toBe("/marketplace?vehicle=12-340");
  });

  it("a car the catalogue does not know opens the garage filter", () => {
    const car = { catalog_make_id: null, catalog_model_id: null, year: 1994 };
    expect(carVehicle(car)).toBeNull();
    expect(carMarketplaceHref(car)).toBe("/marketplace?fit=1");
  });
});

describe("Home: no part twice, never the member's own (H-16, H-19)", () => {
  const p = (id: string) => ({ id });

  it("a later page drops what the page already shows, and its own doubles", () => {
    expect(unseen([p("a"), p("x"), p("x"), p("y")], new Set(["a"])).map((x) => x.id)).toEqual(["x", "y"]);
  });

  it("a member's own parts are left out (H-9)", () => {
    const rows = [{ id: "a", seller_id: "me" }, { id: "b", seller_id: "them" }, { id: "c", seller_id: null }];
    expect(notOwn(rows, "me").map((x) => x.id)).toEqual(["b", "c"]);
  });
});

describe("Home: at most three in a row from one seller (B-1)", () => {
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

describe("Home: newest first across several reads (H-16)", () => {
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

const CATS = [
  { slug: "engine", subcategories: [{ slug: "intake" }, { slug: "turbo" }] },
  { slug: "wheels", subcategories: [{ slug: "rims" }] },
];
const said = (pieces: SaidPiece[]) => pieces.map((p) => (p.strong ? `[${p.text}]` : p.text)).join("");
const state = (over: Partial<WallState> = {}): WallState => ({ ...ALL_PARTS, ...over });

describe("Home: what is chosen lives in the address (H-15, H-18)", () => {
  const known = { carSlugs: ["m3", "s15"], categories: CATS };

  it("reads whose, kind and which exactly", () => {
    expect(parseWallState({ whose: "car:m3", cat: "engine", sub: "turbo" }, known)).toEqual({ whose: "car:m3", cat: "engine", sub: "turbo" });
    expect(parseWallState({ whose: "following" }, known)).toEqual({ whose: "following", cat: null, sub: null });
    expect(parseWallState({}, known)).toEqual(ALL_PARTS);
  });

  it("drops what it does not know instead of failing: another member's car, a made-up kind, another kind's sub", () => {
    expect(parseWallState({ whose: "car:someone-elses" }, known).whose).toBe("all");
    expect(parseWallState({ whose: "everyone" }, known).whose).toBe("all");
    expect(parseWallState({ cat: "boats", sub: "turbo" }, known)).toEqual(ALL_PARTS);
    expect(parseWallState({ cat: "wheels", sub: "turbo" }, known)).toEqual({ whose: "all", cat: "wheels", sub: null });
  });

  it("takes the first of a repeated parameter", () => {
    expect(parseWallState({ whose: ["car:s15", "car:m3"], cat: ["wheels", "engine"] }, known)).toEqual({ whose: "car:s15", cat: "wheels", sub: null });
  });

  it("writes back only what is chosen, and reads back the same", () => {
    expect(wallHref(ALL_PARTS)).toBe("/home");
    expect(wallHref(state({ whose: "car:m3", cat: "engine", sub: "intake" }))).toBe("/home?whose=car%3Am3&cat=engine&sub=intake");
    expect(wallHref(state({ sub: "intake" }))).toBe("/home");
    const chosen = state({ whose: "car:s15", cat: "wheels", sub: "rims" });
    const params = Object.fromEntries(new URL(wallHref(chosen), "https://drvn.test").searchParams);
    expect(parseWallState(params, known)).toEqual(chosen);
  });

  it("deeper or wider adds a history entry; sideways replaces it", () => {
    expect(historyMode(ALL_PARTS, state({ cat: "engine" }))).toBe("push");
    expect(historyMode(state({ cat: "engine" }), state({ cat: "wheels" }))).toBe("replace");
    expect(historyMode(state({ whose: "car:m3" }), state({ whose: "car:s15" }))).toBe("replace");
    expect(historyMode(state({ cat: "engine", sub: "turbo" }), state({ cat: "engine" }))).toBe("push");
    expect(historyMode(state({ whose: "car:m3" }), ALL_PARTS)).toBe("push");
  });

  it("finds the chosen car among the member's own", () => {
    const cars = [{ slug: "m3" }, { slug: "s15" }];
    expect(chosenCar(state({ whose: "car:s15" }), cars)).toEqual({ slug: "s15" });
    expect(chosenCar(state({ whose: "following" }), cars)).toBeNull();
    expect(chosenCar(state({ whose: "car:gone" }), cars)).toBeNull();
  });
});

describe("Home: the sentence says what is showing (H-17)", () => {
  const base = { car: null, categoryLabel: null, subLabel: null, count: null, empty: false, hasCars: true };

  it("all parts: yours first for a member with a car, newest first without", () => {
    expect(said(wallSentence({ ...base, state: ALL_PARTS }))).toBe("[Parts for sale, ]yours first");
    expect(said(wallSentence({ ...base, state: ALL_PARTS, hasCars: false }))).toBe("[Parts for sale, ]newest first");
    // The opening sentence is two lines by its own break, after the comma
    // (Tuner's Home); no other sentence carries one.
    expect(wallSentence({ ...base, state: ALL_PARTS }).map((piece) => Boolean(piece.breakAfter))).toEqual([true, false]);
    expect(wallSentence({ ...base, state: ALL_PARTS, hasCars: false }).map((piece) => Boolean(piece.breakAfter))).toEqual([true, false]);
    expect(wallSentence({ ...base, state: { ...ALL_PARTS, cat: "engine" }, categoryLabel: "Engine" }).some((piece) => piece.breakAfter)).toBe(false);
  });

  it("one car gives its count, 99+ past the cap, and never says the parts fit; only what is chosen is black", () => {
    const car = { ...base, state: state({ whose: "car:m3" }), car: "2003 BMW M3" };
    expect(said(wallSentence({ ...car, count: 4 }))).toBe("[4] parts for your [2003 BMW M3]");
    expect(said(wallSentence({ ...car, count: 1 }))).toBe("[1] part for your [2003 BMW M3]");
    expect(said(wallSentence({ ...car, count: 100 }))).toBe("[99+] parts for your [2003 BMW M3]");
    expect(said(wallSentence({ ...car, count: 4, categoryLabel: "Engine" }))).toBe("[4] [Engine] parts for your [2003 BMW M3]");
    expect(said(wallSentence({ ...car, count: 2, categoryLabel: "Engine", subLabel: "Turbo" }))).toBe("[2] parts in [Turbo] for your [2003 BMW M3]");
    expect(said(wallSentence({ ...car, count: null }))).toBe("Parts for your [2003 BMW M3]");
    expect(said(wallSentence({ ...car, count: null, categoryLabel: "Engine" }))).toBe("[Engine] parts for your [2003 BMW M3]");
    for (const count of [0, 1, 4, 100]) expect(said(wallSentence({ ...car, count }))).not.toMatch(/fit/i);
  });

  it("a kind, and sellers you follow, without a figure", () => {
    expect(said(wallSentence({ ...base, state: state({ cat: "engine" }), categoryLabel: "Engine" }))).toBe("[Engine] parts for sale");
    expect(said(wallSentence({ ...base, state: state({ cat: "engine", sub: "turbo" }), categoryLabel: "Engine", subLabel: "Turbo" }))).toBe("Parts in [Turbo] for sale");
    expect(said(wallSentence({ ...base, state: state({ whose: "following" }) }))).toBe("Parts from [sellers you follow]");
  });

  it("with nothing to show, it says so for what is chosen", () => {
    expect(said(wallSentence({ ...base, state: ALL_PARTS, empty: true }))).toBe("[Nothing is for sale ][right now]");
    expect(said(wallSentence({ ...base, state: state({ whose: "car:m3", cat: "exhaust" }), car: "2003 BMW M3", categoryLabel: "Exhaust", empty: true }))).toBe(
      "No [Exhaust] parts for your [2003 BMW M3]"
    );
    expect(said(wallSentence({ ...base, state: state({ whose: "car:m3" }), car: "2003 BMW M3", empty: true }))).toBe("No parts for your [2003 BMW M3]");
    expect(
      said(wallSentence({ ...base, state: state({ whose: "car:m3", cat: "engine", sub: "turbo" }), car: "2003 BMW M3", categoryLabel: "Engine", subLabel: "Turbo", empty: true }))
    ).toBe("No parts in [Turbo] for your [2003 BMW M3]");
    expect(said(wallSentence({ ...base, state: state({ whose: "following" }), empty: true }))).toBe("No parts from [sellers you follow]");
    expect(said(wallSentence({ ...base, state: state({ cat: "engine" }), categoryLabel: "Engine", empty: true }))).toBe("No [Engine] parts for sale right now");
  });
});

describe("Home: the end of the wall (H-20)", () => {
  it("one car: that is everything in what is chosen for it, then every car, then everything for it", () => {
    const end = wallEnd(state({ whose: "car:m3", cat: "engine", sub: "turbo" }), { what: "Turbos & Superchargers", car: "2003 BMW M3" });
    expect(said(end.said)).toBe("[That is everything] in Turbos & Superchargers shown for your 2003 BMW M3.");
    expect(end.wider.map((w) => w.label)).toEqual(["See Turbos & Superchargers for every car", "Everything for this car"]);
    expect(end.wider[0].state).toEqual({ whose: "all", cat: "engine", sub: "turbo" });
    expect(end.wider[1].state).toEqual({ whose: "car:m3", cat: null, sub: null });
    const whole = wallEnd(state({ whose: "car:m3" }), { what: null, car: "2003 BMW M3" });
    expect(said(whole.said)).toBe("[That is everything] shown for your 2003 BMW M3.");
    expect(whole.wider.map((w) => w.label)).toEqual(["See all parts"]);
  });

  it("a car's end claims no fit: its wall holds parts off the same model too, which may not fit (night review, finding 8)", () => {
    for (const what of [null, "Turbos & Superchargers"]) {
      const words = said(wallEnd(state({ whose: "car:m3", cat: what ? "engine" : null }), { what, car: "2003 BMW M3" }).said);
      expect(words).not.toMatch(/listed for|fits?\b/i);
      expect(words).toMatch(/shown for your 2003 BMW M3\.$/);
    }
  });

  it("sellers you follow: everything from them, then from everyone", () => {
    const end = wallEnd(state({ whose: "following", cat: "engine" }), { what: "Engine", car: null });
    expect(said(end.said)).toBe("[That is everything] in Engine from the sellers you follow.");
    expect(end.wider.map((w) => w.label)).toEqual(["See Engine from everyone", "Everything from them"]);
  });

  it("all parts in a kind: the part type widens, and the Marketplace searches further", () => {
    const sub = wallEnd(state({ cat: "performance", sub: "exhaust" }), { what: "Exhaust & Downpipes", car: null });
    expect(said(sub.said)).toBe("[That is everything] in Exhaust & Downpipes.");
    expect(sub.wider).toEqual([
      { state: { whose: "all", cat: "performance", sub: null }, label: "Every part type" },
      { href: "/marketplace/performance/exhaust", label: "Open in Marketplace" },
    ]);
    expect(wallEnd(state({ cat: "engine" }), { what: "Engine", car: null }).wider).toEqual([{ href: "/marketplace/engine", label: "Open in Marketplace" }]);
  });

  it("all parts, nothing chosen: every part for sale, and the Marketplace to search", () => {
    const end = wallEnd(ALL_PARTS, { what: null, car: null });
    expect(said(end.said)).toBe("[That is every part] for sale right now.");
    expect(end.wider).toEqual([{ href: "/marketplace", label: "Search and filter in Marketplace" }]);
  });
});

describe("Home: a kind in the sentence is the bar's word (round 9)", () => {
  it("one word, said naturally", () => {
    expect(CATEGORIES.map((c) => kindWord(c.slug, c.label))).toEqual(["Performance", "Engine", "Exterior", "Interior", "Brake", "Wheel"]);
    expect(CATEGORIES.map((c) => KIND_SHORT[c.slug])).toEqual(["Performance", "Engine", "Exterior", "Interior", "Brakes", "Wheels"]);
  });
});

describe("Home: a preview at the tap, from the cards on screen (plan: narrows in place, design C)", () => {
  const all = { whose: "all", cat: null, sub: null } as const;
  const engine = { whose: "all", cat: "engine", sub: null } as const;
  const turbo = { whose: "all", cat: "engine", sub: "turbo" } as const;
  const car = { whose: "car:golf", cat: null, sub: null } as const;
  const NOW = 1_000_000;
  const card = (id: string, category: string | null, subcategory: string | null = null, status_flag: string | null = null, extra: Partial<WallCard> = {}): WallCard =>
    ({ id, category, subcategory, status_flag, tier: "newest", seller_run: false, read_at: 42, seen_at: NOW - 1000, seller_id: "s", ...extra }) as WallCard;
  const whole = (state: WallState, cards: WallCard[]) => ({ state, cards, complete: true });
  const ids = (cards: WallCard[] | null) => cards?.map((c) => c.id) ?? null;
  const at = { now: NOW };

  it("a kind within the same whose, or a type within the kind, narrows; wider or another whose does not", () => {
    expect(narrowsWithin(all, engine)).toBe(true);
    expect(narrowsWithin(engine, turbo)).toBe(true);
    expect(narrowsWithin(all, turbo)).toBe(true);
    expect(narrowsWithin(engine, engine)).toBe(true);
    expect(narrowsWithin(engine, all)).toBe(false);
    expect(narrowsWithin(turbo, engine)).toBe(false);
    expect(narrowsWithin(engine, { ...engine, cat: "wheels" })).toBe(false);
    expect(narrowsWithin(all, car)).toBe(false);
    expect(narrowsWithin(car, all)).toBe(false);
  });

  it("filters the cards on screen by kind, in their order, leaving out a part no longer for sale", () => {
    const cards = [card("a", "engine", "turbo"), card("b", "wheels"), card("c", "engine", "intake"), card("d", "engine", null, "sold"), card("e", "engine", "turbo")];
    expect(ids(previewFrom(engine, whole(all, cards), at))).toEqual(["a", "c", "e"]);
    expect(ids(previewFrom(turbo, whole(engine, cards), at))).toEqual(["a", "e"]);
  });

  it("a card whose kind was not read is never shown for a kind", () => {
    expect(previewFrom(engine, whole(all, [card("a", null)]), at)).toBeNull();
  });

  it("only from the wall on screen, and only what narrows within it: another whose never is", () => {
    const screen = whole(car, [card("s", "engine")]);
    expect(ids(previewFrom({ ...car, cat: "engine" }, screen, at))).toEqual(["s"]);
    expect(previewFrom(engine, screen, at)).toBeNull();
    expect(previewFrom({ whose: "following", cat: null, sub: null }, screen, at)).toBeNull();
    expect(previewFrom(all, whole(engine, [card("x", "engine")]), at)).toBeNull();
    expect(previewFrom(engine, null, at)).toBeNull();
  });

  it("an incomplete wall cannot supply a preview (finding 22)", () => {
    expect(previewFrom(engine, { state: all, cards: [card("a", "engine")], complete: false }, at)).toBeNull();
  });

  it("a part sold, reserved, unavailable or being checked is never in a preview (finding 5)", () => {
    const cards = ["sold", "reserved", "unavailable"].map((flag) => card(flag, "engine", null, flag));
    expect(previewFrom(engine, whole(all, cards), at)).toBeNull();
    expect(previewFrom(engine, whole(all, [card("kept", "engine")]), { ...at, exclude: new Set(["kept"]) })).toBeNull();
  });

  it("a card is shown for fifteen minutes after it reached this browser, on its own clock, whatever the server's says (finding 6, ruled 18 December)", () => {
    expect(PREVIEW_FRESH_MS).toBe(15 * 60_000);
    const aged = (ms: number) => card(`${ms}`, "engine", null, null, { seen_at: NOW - ms });
    expect(ids(previewFrom(engine, whole(all, [aged(PREVIEW_FRESH_MS - 1)]), at))).toEqual([`${PREVIEW_FRESH_MS - 1}`]);
    expect(previewFrom(engine, whole(all, [aged(PREVIEW_FRESH_MS)]), at)).toBeNull();
    expect(previewFrom(engine, whole(all, [aged(-5)]), at)).toBeNull();
    expect(previewFrom(engine, whole(all, [card("never", "engine", null, null, { seen_at: undefined })]), at)).toBeNull();
    // A server's clock an hour ahead of this one changes nothing.
    expect(ids(previewFrom(engine, whole(all, [card("ahead", "engine", null, null, { read_at: NOW + 3_600_000 })]), at))).toEqual(["ahead"]);
  });

  it("B-1: filtering out the seller between runs the seller limit again, within the tier only (finding 14)", () => {
    const listed = (n: number) => new Date(Date.UTC(2026, 11, 1) - n * 60_000).toISOString();
    const near = (id: string, seller: string, n: number, category = "engine") =>
      card(id, category, null, null, { tier: "near", seller_run: true, seller_id: seller, listed_at: listed(n) });
    // A A A B A C: B is not Engine, so A would have four in a row.
    const cards = [near("a1", "A", 1), near("a2", "A", 2), near("a3", "A", 3), near("b1", "B", 4, "wheels"), near("a4", "A", 5), near("c1", "C", 6)];
    expect(ids(previewFrom(engine, whole(all, cards), at))).toEqual(["a1", "a2", "a3", "c1", "a4"]);
    // A tier where B-1 does not hold is left in its order, and no card crosses a tier.
    const stated = ["x1", "x2", "x3", "x4"].map((id) => card(id, "engine", null, null, { tier: "stated", seller_id: "A" }));
    expect(ids(arrangePreview([...stated, near("n1", "B", 1)]))).toEqual(["x1", "x2", "x3", "x4", "n1"]);
  });

  it("a preview is at most a page", () => {
    const cards = Array.from({ length: 60 }, (_, i) => card(String(i), "engine"));
    expect(previewFrom(engine, whole(all, cards), at)).toHaveLength(PREVIEW_MOST);
  });

  it("H-17: a prepared preview names its car, with no figure; a car the member does not have has none (finding 3)", () => {
    const words = (said: { text: string }[] | null) => said?.map((part) => part.text).join("") ?? null;
    const cars = [{ slug: "golf", year: 2019, make: "Volkswagen", model: "Golf R" }];
    const named = previewSentence({ whose: "car:golf", cat: "engine", sub: null }, cars);
    expect(words(named)).toBe(
      words(wallSentence({ state: { whose: "car:golf", cat: "engine", sub: null }, car: "2019 Volkswagen Golf R", categoryLabel: "Engine", subLabel: null, count: null, empty: false, hasCars: true }))
    );
    expect(words(named)).toMatch(/2019 Volkswagen Golf R/);
    expect(named?.some((part) => "figure" in part && part.figure !== undefined)).toBe(false);
    expect(words(previewSentence({ whose: "car:golf", cat: null, sub: null }, cars))).toMatch(/2019 Volkswagen Golf R/);
    expect(previewSentence({ whose: "car:gone", cat: null, sub: null }, cars)).toBeNull();
    const kind = previewSentence(engine, cars);
    expect(words(kind)).toBe(words(wallSentence({ state: engine, car: null, categoryLabel: "Engine", subLabel: null, count: null, empty: false, hasCars: true })));
    expect(words(previewSentence({ whose: "following", cat: null, sub: null }, []))).toMatch(/sellers you follow/);
  });
});

describe("Home: which kinds can be pressed (the drawing dims the empty ones)", () => {
  it("lit when present, when chosen, or when not known", () => {
    const present = { kinds: ["engine"], subs: ["engine/turbo"] };
    expect(kindLit(present, false, "engine")).toBe(true);
    expect(kindLit(present, false, "wheels-tires")).toBe(false);
    expect(kindLit(present, true, "wheels-tires")).toBe(true);
    expect(kindLit(present, false, "engine", "turbo")).toBe(true);
    expect(kindLit(present, false, "engine", "intake")).toBe(false);
    expect(kindLit(null, false, "wheels-tires")).toBe(true);
  });

  it("a part on the wall lights its kind, whatever the copy says; not known stays not known", () => {
    expect(withKindsOf({ kinds: ["engine"], subs: [] }, [{ category: "wheels-tires", subcategory: "wheels" }, { category: "engine", subcategory: null }, {}])).toEqual({
      kinds: ["engine", "wheels-tires"],
      subs: ["wheels-tires/wheels"],
    });
    expect(withKindsOf(null, [{ category: "engine" }])).toBeNull();
  });

  it("names only the parts that would light something, so a wall already lit says nothing", () => {
    const known = { kinds: ["engine"], subs: ["engine/turbo"] };
    const cards = [
      { id: "lit", category: "engine", subcategory: "turbo" },
      { id: "no type", category: "engine", subcategory: null },
      { id: "type", category: "engine", subcategory: "intake" },
      { id: "kind", category: "wheels-tires", subcategory: null },
      { id: "neither" },
    ];
    expect(unlitParts(known, cards).map((c) => c.id)).toEqual(["type", "kind"]);
    expect(unlitParts(withKindsOf(known, cards), cards)).toEqual([]);
    expect(unlitParts(null, cards)).toEqual([]);
  });
});
