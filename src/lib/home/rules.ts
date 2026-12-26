import type { ListingCardData } from "@/components/ui";
import { categoryHref, marketplaceHref } from "@/lib/marketplace/state";
import { getCategory } from "@/lib/marketplace/taxonomy";
import { carTitle } from "@/lib/vehicles/label";

/**
 * Home's fixed rules (PRD H-14 to H-21). Home is one wall of parts, narrowed
 * by whose, what kind and which exactly; everything that decides what the
 * wall holds, in what order, what its sentence and its end say and what a
 * card says is here, as plain functions over rows the reads in `./reads`
 * return. No model and no learned ranking (H-14).
 *
 * Nothing here touches the database, so the wall runs the same rules in the
 * browser as it loads on that the server ran for the first screen.
 */

/** How many of a member's cars the band shows: the main car, then the
 *  newest. The Garage holds the rest. */
export const HOME_CAR_LIMIT = 6;
/** A member's follows are read newest first up to this many; the list rides
 *  in a query's address, which has a length limit. */
export const FOLLOWED_SELLER_LIMIT = 150;
/** "Sellers to follow" rows. */
export const SUGGESTED_SELLER_LIMIT = 4;
/** Past this one car's sentence says "99+". */
export const CAR_COUNT_CAP = 99;

// ── What a card says (H-9, FT-1 to FT-4) ───────────────────────────────────

/** The line on a followed seller's part (H-19). */
export function followLine(sellerName: string | null | undefined): string {
  const name = (sellerName ?? "").trim();
  return name ? `You follow ${name}` : "From a seller you follow";
}

// ── A car in the Marketplace (D-10) ─────────────────────────────────────────

type CatalogCar = { catalog_make_id: number | null; catalog_model_id: number | null; year: number | null };

/** A car as the Marketplace's vehicle filter names it, or null for a car the
 *  catalogue does not know (typed by hand and never matched). */
export function carVehicle(car: CatalogCar): { vehicle: string; vyear?: string } | null {
  if (!car.catalog_make_id || !car.catalog_model_id) return null;
  return {
    vehicle: `${car.catalog_make_id}-${car.catalog_model_id}`,
    ...(car.year ? { vyear: String(car.year) } : {}),
  };
}

/** The Marketplace on one car: where its block's "See all" and its side row
 *  go. A car the catalogue does not know opens the "Fits my garage" filter. */
export function carMarketplaceHref(car: CatalogCar): string {
  const vehicle = carVehicle(car);
  return vehicle ? marketplaceHref(vehicle) : marketplaceHref({ fit: "1" });
}

/** A later page of one section: never a part already on the page. */
export function unseen<T extends { id: string }>(items: readonly T[], seen: ReadonlySet<string>): T[] {
  const local = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id) || local.has(item.id)) return false;
    local.add(item.id);
    return true;
  });
}

/** Never the member's own part (H-9). */
export function notOwn<T extends { seller_id?: string | null }>(items: readonly T[], viewerId: string): T[] {
  return items.filter((item) => item.seller_id !== viewerId);
}

// ── At most three in a row from one seller (H-8, B-1) ──────────────────────

/** The longest run one seller gets while another seller's part is waiting. */
export const MAX_SELLER_RUN = 3;
/** How many of one seller's parts wait for another seller's before the
 *  oldest of them is let through anyway. */
export const SELLER_HOLD_LIMIT = 12;

export type SellerRun<T> = {
  /** The seller of the last part placed, and how many they have in a row. */
  seller: string | null;
  count: number;
  /** Parts waiting for another seller's part to break the run, in order. */
  held: T[];
};

export function emptySellerRun<T>(): SellerRun<T> {
  return { seller: null, count: 0, held: [] };
}

/**
 * Arranges parts that arrive newest first so one seller never has more than
 * three in a row while another seller's part is among the next twelve.
 *
 * The rule, over the whole ordered list: parts are placed in the order they
 * arrive. A part that would be a fourth in a row from its seller waits; the
 * next part from anyone else goes ahead of it, and then the waiting parts
 * follow in their own order, three at a time. When more than twelve are
 * waiting, the oldest goes through: a seller who lists a long run with nobody
 * else in between is shown as a run, not hidden. At the end of the list
 * (`final`) whatever is waiting is placed, in order.
 *
 * It is a pass with a small memory (`state`), and it only ever appends:
 * running it over a list in one go gives the same order as running it page
 * by page and carrying the state across. So "Show more" never moves a part
 * that is already on the page, and the order does not depend on how big a
 * page is.
 */
export function arrangeBySeller<T extends { id: string; seller_id?: string | null }>(
  state: SellerRun<T>,
  incoming: readonly T[],
  options: { final?: boolean } = {}
): { placed: T[]; state: SellerRun<T> } {
  const placed: T[] = [];
  let seller = state.seller;
  let count = state.count;
  const held = [...state.held];

  const sellerOf = (item: T) => item.seller_id ?? `part:${item.id}`;
  const fits = (item: T) => sellerOf(item) !== seller || count < MAX_SELLER_RUN;
  const place = (item: T) => {
    const next = sellerOf(item);
    count = next === seller ? count + 1 : 1;
    seller = next;
    placed.push(item);
  };
  const drain = () => {
    while (held.length && fits(held[0])) place(held.shift() as T);
  };

  for (const item of incoming) {
    drain();
    if (fits(item)) {
      place(item);
      drain();
    } else {
      held.push(item);
      if (held.length > SELLER_HOLD_LIMIT) place(held.shift() as T);
    }
  }
  if (options.final) {
    while (held.length) place(held.shift() as T);
  }
  return { placed, state: { seller, count, held } };
}

// ── Newest first, from several reads ───────────────────────────────────────

type Dated = { id: string; published_at?: string | null; created_at?: string | null };

function listedAt(row: Dated): string {
  return row.published_at ?? row.created_at ?? "";
}

/** Newest first, then by id, the same total order the database pages by. */
export function byNewest(a: Dated, b: Dated): number {
  const at = listedAt(a);
  const bt = listedAt(b);
  if (at !== bt) {
    const am = Date.parse(at);
    const bm = Date.parse(bt);
    if (am !== bm && !Number.isNaN(am) && !Number.isNaN(bm)) return bm - am;
    // Same millisecond: the database's own text holds the microseconds.
    return at < bt ? 1 : -1;
  }
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * One newest-first page out of several newest-first reads that all started
 * from the same position (More for your makes reads once per make). A part in
 * two of them is one part. `last` is the position the next page reads from:
 * the last part of this page, so no read skips a part another read had yet
 * to give.
 */
export function mergeNewest<T extends Dated>(lists: readonly (readonly T[])[], limit: number): { rows: T[]; hasMore: boolean; last: T | null } {
  const byId = new Map<string, T>();
  for (const list of lists) for (const row of list) if (!byId.has(row.id)) byId.set(row.id, row);
  const merged = [...byId.values()].sort(byNewest);
  const rows = merged.slice(0, limit);
  return { rows, hasMore: merged.length > limit, last: rows.length ? rows[rows.length - 1] : null };
}

// ── The wall: what is chosen (H-15, H-18) ───────────────────────────────────

/** Whose parts: everyone's, one of the member's cars (by its slug), or
 *  sellers they follow. The band's own words for it. */
export type Whose = "all" | "following" | `car:${string}`;

/** What the wall is narrowed to, as the address keeps it. */
export type WallState = { whose: Whose; cat: string | null; sub: string | null };

export const ALL_PARTS: WallState = { whose: "all", cat: null, sub: null };

type Taxonomy = readonly { slug: string; subcategories: readonly { slug: string }[] }[];

/**
 * The wall's state from the address (`?whose=car:<slug>|following&cat=&sub=`).
 * Anything it does not know is dropped, not refused: a car that is not the
 * member's, a category that does not exist, a subcategory of another one.
 */
export function parseWallState(
  params: { whose?: string | string[]; cat?: string | string[]; sub?: string | string[] },
  { carSlugs, categories }: { carSlugs: readonly string[]; categories: Taxonomy }
): WallState {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const rawWhose = one(params.whose);
  const whose: Whose =
    rawWhose === "following"
      ? "following"
      : rawWhose.startsWith("car:") && carSlugs.includes(rawWhose.slice(4))
        ? (rawWhose as Whose)
        : "all";
  const category = categories.find((c) => c.slug === one(params.cat)) ?? null;
  const sub = category?.subcategories.find((s) => s.slug === one(params.sub))?.slug ?? null;
  return { whose, cat: category?.slug ?? null, sub };
}

/** The address of a state: Home with only what is chosen. */
export function wallHref(state: WallState): string {
  const params = new URLSearchParams();
  if (state.whose !== "all") params.set("whose", state.whose);
  if (state.cat) params.set("cat", state.cat);
  if (state.cat && state.sub) params.set("sub", state.sub);
  const query = params.toString();
  return query ? `/home?${query}` : "/home";
}

function depth(state: WallState): number {
  return (state.whose !== "all" ? 1 : 0) + (state.cat ? 1 : 0) + (state.sub ? 1 : 0);
}

/**
 * H-18: how a change goes into the history. Choosing another one at the same
 * step (another car, another category) replaces the entry; going deeper or
 * wider adds one, so Back undoes the last step before it leaves the page.
 */
export function historyMode(from: WallState, to: WallState): "push" | "replace" {
  return depth(from) === depth(to) ? "replace" : "push";
}

/**
 * The kinds and part types the wall has any part of, for what is chosen
 * (the drawing dims the rest). `subs` names a part type as "kind/type". Null
 * when it is not known (not read, or the read failed): every choice is lit,
 * as a read that failed is never drawn as empty.
 */
export type KindsPresent = { kinds: readonly string[]; subs: readonly string[] } | null;

/** Whether a kind (or, with `sub`, a part type) can be pressed. The one
 *  chosen always can, so the member can always leave it the same way. */
export function kindLit(present: KindsPresent, chosen: boolean, cat: string, sub?: string): boolean {
  if (chosen || !present) return true;
  return sub === undefined ? present.kinds.includes(cat) : present.subs.includes(`${cat}/${sub}`);
}

type Kinded = { category?: string | null; subcategory?: string | null };

/** A part on the wall is proof of its kind, whatever a copy a minute old
 *  says. It only ever lights: a kind with no card here stays as it was. */
export function withKindsOf(known: KindsPresent, cards: readonly Kinded[]): KindsPresent {
  if (!known) return null;
  const kinds = new Set(known.kinds);
  const subs = new Set(known.subs);
  for (const { category, subcategory } of cards) {
    if (!category) continue;
    kinds.add(category);
    if (subcategory) subs.add(`${category}/${subcategory}`);
  }
  return { kinds: [...kinds], subs: [...subs] };
}

/** The parts whose kind or part type would be dimmed as things are known. */
export function unlitParts<T extends Kinded>(known: KindsPresent, cards: readonly T[]): T[] {
  return cards.filter(
    ({ category, subcategory }) =>
      category && !(kindLit(known, false, category) && (!subcategory || kindLit(known, false, category, subcategory)))
  );
}

// ── A preview at the tap (docs/plans/2026-12-home-narrows-in-place.md) ─────

/** At most a page of cards is shown as a preview. */
export const PREVIEW_MOST = 24;
/** A card on screen is used for a preview for fifteen minutes after it
 *  reached this browser; after that the wall is old enough that waiting for
 *  the server is right. (The orchestrator's ruling, 18 December 2026, against
 *  the review's minute, which was for cards read ahead and never seen.) */
export const PREVIEW_FRESH_MS = 15 * 60_000;

/**
 * A card on Home's wall, with where it stands on the wall it was read for:
 * its tier, whether B-1 (three in a row from one seller) holds there, when
 * it was listed, which read of the server's it came in (`read_at`, the
 * server's clock: a name for the read, never compared with this one) and
 * when that read reached this browser (`seen_at`, the browser's own clock).
 * Kept through reading on, Back and a later check of its price and state,
 * never read afresh by them. `strayed`: that check found it no longer stands
 * where it did (its seller unfollowed, its fit withdrawn). It keeps its place
 * on screen, and is never in a preview.
 */
export type WallCard = ListingCardData & {
  tier?: string;
  seller_run?: boolean;
  listed_at?: string | null;
  read_at?: number;
  seen_at?: number;
  strayed?: boolean;
};

/**
 * Whether every part of `to` is among the parts of `from`: the same whose,
 * and `to` as narrow or narrower (a kind within it, a part type within the
 * kind). Only then can `from`'s cards be filtered down to `to`'s; another
 * whose never is, whatever a card's fit line says.
 */
export function narrowsWithin(from: WallState, to: WallState): boolean {
  if (from.whose !== to.whose) return false;
  if (!from.cat) return true;
  if (from.cat !== to.cat) return false;
  return !from.sub || from.sub === to.sub;
}

/** The cards on screen, the wall they were read for, and whether all of it
 *  was read (a tier that failed, or a fit not all read, is not). */
export type PreviewSource<T extends WallCard> = { state: WallState; cards: readonly T[]; complete: boolean };

/**
 * The cards on screen that belong to `to`, at a tap, until the server
 * answers (a preview: never a count or an ending). Only from a wall that
 * was read whole and that `to` narrows within; only a card for sale, not
 * one being checked again (`exclude`) nor one that no longer stands where it
 * did (`strayed`), and one that reached this browser
 * under fifteen minutes ago by its own clock. The member's own parts are
 * never on the wall (H-16: the server's reads leave them out), so a
 * preview, which only filters the wall, has none either: the same set the
 * answer will have. In each tier's own order,
 * with B-1 applied again where it holds, since filtering can bring one
 * seller's parts together. Null when there are none: the wall then waits
 * for the server; it never means there are none.
 */
export function previewFrom<T extends WallCard>(
  to: WallState,
  source: PreviewSource<T> | null,
  { now, exclude }: { now: number; exclude?: ReadonlySet<string> }
): T[] | null {
  if (!source?.complete || !narrowsWithin(source.state, to)) return null;
  const cards = source.cards.filter(
    (card) =>
      !card.status_flag &&
      !card.strayed &&
      !exclude?.has(card.id) &&
      typeof card.seen_at === "number" &&
      now >= card.seen_at &&
      now - card.seen_at < PREVIEW_FRESH_MS &&
      (!to.cat || card.category === to.cat) &&
      (!to.sub || card.subcategory === to.sub)
  );
  return cards.length ? arrangePreview(cards).slice(0, PREVIEW_MOST) : null;
}

/** Each tier's cards together, in order; where B-1 holds, newest first and
 *  then no more than three in a row from one seller. Never across tiers. */
export function arrangePreview<T extends WallCard>(cards: readonly T[]): T[] {
  const placed: T[] = [];
  for (let at = 0; at < cards.length; ) {
    let end = at + 1;
    while (end < cards.length && cards[end].tier === cards[at].tier) end += 1;
    const group = cards.slice(at, end);
    if (group[0].seller_run) {
      const newest = [...group].sort((a, b) => byNewest({ id: a.id, published_at: a.listed_at }, { id: b.id, published_at: b.listed_at }));
      placed.push(...arrangeBySeller(emptySellerRun<T>(), newest, { final: true }).placed);
    } else {
      placed.push(...group);
    }
    at = end;
  }
  return placed;
}

/** The car a state names, among the member's cars. */
export function chosenCar<C extends { slug: string }>(state: WallState, cars: readonly C[]): C | null {
  return state.whose.startsWith("car:") ? cars.find((car) => `car:${car.slug}` === state.whose) ?? null : null;
}

// ── The wall's sentence (H-17) and its end (H-20) ───────────────────────────

/** A piece of the sentence: `strong` pieces carry it, the rest is grey. */
/** A piece of a sentence. `breakAfter` ends the line after it: Home's opening
 *  sentence is set on two lines, as its drawing has it (Tuner's Home). */
export type SaidPiece = {
  text: string;
  strong?: boolean;
  breakAfter?: boolean;
  /** The count, when this piece is it: it rolls (RollingFigure) as the sentence changes. */
  figure?: number;
};

/**
 * The sentence at the top of the wall: what is showing, in words. A figure
 * only when narrowed to one of the member's cars (the count, "99+" past the
 * cap); with nothing to show it says so. It never says the parts fit: each
 * card says what is known (rule 7).
 *
 * Black is what the member chose, and only that (DESIGN.md, Type): the
 * figure, the kind, the part type and whose. "parts", "for sale" and "No"
 * stay grey: "[Performance] parts for sale", "[9] [Engine] parts for your
 * [2003 BMW M3]". With All parts and no kind it invites: "[Shop all parts]
 * for sale", the same words for every member (Neil's wording, 24 Dec 2026;
 * before that day it said how the wall is ordered, "Parts for sale, yours
 * first" or "newest first"; the order is H-16's and needs no saying). That
 * opening sentence, and only it, is two lines by its own break, after "Shop
 * all parts"; every other sentence wraps where it needs to.
 */
export function wallSentence({
  state,
  car,
  categoryLabel,
  subLabel,
  count,
  empty,
}: {
  state: WallState;
  /** The chosen car's full name, when one is chosen. */
  car: string | null;
  categoryLabel: string | null;
  subLabel: string | null;
  /** One car's count, capped above CAR_COUNT_CAP; null when not counted. */
  count: number | null;
  /** Nothing to show for what is chosen. */
  empty: boolean;
}): SaidPiece[] {
  const whose: SaidPiece[] = car
    ? [{ text: " for your " }, { text: car, strong: true }]
    : state.whose === "following"
      ? [{ text: " from " }, { text: "sellers you follow", strong: true }]
      : [];
  // The kind leads the noun ("[Engine] parts"); a part type follows it
  // ("parts in [Turbo]"), as the bar names them.
  const noun = (word: string): SaidPiece[] =>
    subLabel
      ? [{ text: word }, { text: " in " }, { text: subLabel, strong: true }]
      : categoryLabel
        ? [{ text: categoryLabel, strong: true }, { text: ` ${word}` }]
        : [{ text: word }];

  // With nothing to show it says so in as few words as the count would take,
  // so it takes no more room (round 9): "No [Performance] parts for your
  // [2013 Hyundai Genesis Coupe]", "No parts from [sellers you follow]".
  // With nothing chosen at all, nothing is picked out: all black.
  if (empty) {
    if (state.whose === "all" && !categoryLabel && !subLabel) return [{ text: "Nothing is for sale ", strong: true }, { text: "right now", strong: true }];
    const none = joined([{ text: "No " }, ...noun("parts")]);
    return joined([...none, ...(state.whose === "all" ? [{ text: " for sale right now" }] : whose)]);
  }

  if (car) {
    const figure = count === null ? null : count > CAR_COUNT_CAP ? `${CAR_COUNT_CAP}+` : String(count);
    const word = count === 1 ? "part" : "parts";
    return joined([
      ...(figure && count !== null ? [{ text: figure, strong: true, figure: Math.min(count, CAR_COUNT_CAP) }, { text: " " }] : []),
      ...capital(noun(word), !figure),
      ...whose,
    ]);
  }
  if (!categoryLabel && !subLabel && !whose.length) return [{ text: "Shop all parts ", strong: true, breakAfter: true }, { text: "for sale" }];
  return joined([...capital(noun("parts"), true), ...(whose.length ? whose : [{ text: " for sale" }])]);
}

/** Pieces of the same tone side by side become one. */
function joined(pieces: SaidPiece[]): SaidPiece[] {
  const out: SaidPiece[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    // The count stays a piece of its own, so it can roll; a line ends where a piece says.
    if (last && Boolean(last.strong) === Boolean(piece.strong) && last.figure === undefined && piece.figure === undefined && !last.breakAfter) out[out.length - 1] = { ...last, text: last.text + piece.text };
    else out.push(piece);
  }
  return out;
}

/** The sentence's first word with a capital, when it opens the sentence. */
function capital(pieces: SaidPiece[], opens: boolean): SaidPiece[] {
  if (!opens || !pieces.length) return pieces;
  const [first, ...rest] = pieces;
  return [{ ...first, text: first.text.charAt(0).toUpperCase() + first.text.slice(1) }, ...rest];
}

/** A kind's name where room is short, as its button has it in the bar, and
 *  Home's sentence says it the same way: one word, but "Brakes & Suspension",
 *  whose suspension parts nobody would look for under "Brakes" (Neil, 26
 *  December 2026). */
export const KIND_SHORT: Record<string, string> = {
  performance: "Performance",
  engine: "Engine",
  "exterior-body": "Exterior",
  "interior-lighting": "Interior",
  "brakes-suspension": "Brakes & Suspension",
  "wheels-tires": "Wheels",
};

/** A kind as the sentence says it before "parts": the bar's word, read
 *  naturally ("Wheel parts", not "Wheels parts"). Short, as the bar's word
 *  is (round 9). */
export function kindWord(slug: string, label: string): string {
  if (slug === "brakes-suspension") return "Brake & Suspension";
  if (slug === "wheels-tires") return "Wheel";
  return KIND_SHORT[slug] ?? label;
}

/** What kind is chosen, in the words the page uses: the kind's label, its
 *  word before "parts" (`kindWord`), and the part type's label. */
export function kindWords(state: WallState): { label: string | null; word: string | null; sub: string | null } {
  const category = state.cat ? getCategory(state.cat) ?? null : null;
  const sub = category && state.sub ? category.subcategories.find((s) => s.slug === state.sub) ?? null : null;
  return { label: category?.label ?? null, word: category ? kindWord(category.slug, category.label) : null, sub: sub?.label ?? null };
}

/**
 * The sentence for a preview, known at the tap and never with a figure: a
 * car's names the car ("Engine parts for your 2003 BMW M3"), so the cards
 * under it and the heading say the same thing. A car's sentence changes
 * again when the server answers with its count (DESIGN.md: the one heading
 * that changes twice). None for a car the member does not have.
 */
export function previewSentence(
  state: WallState,
  cars: readonly { slug: string; year: number | null; make: string | null; model: string | null }[]
): SaidPiece[] | null {
  const car = chosenCar(state, cars);
  if (state.whose.startsWith("car:") && !car) return null;
  const kind = kindWords(state);
  return wallSentence({
    state,
    car: car ? carTitle(car) : null,
    categoryLabel: kind.word,
    subLabel: kind.sub,
    count: null,
    empty: false,
  });
}

/** A wall's identity (`wallIdentity` in ./reads): 64 lowercase hex characters. */
export const WALL_IDENTITY = /^[0-9a-f]{64}$/;

/** A way on from the wall's end: the state it opens on Home, or a page. */
export type Wider = { label: string } & ({ state: WallState; href?: never } | { href: string; state?: never });

/**
 * H-20: the wall's end says that is everything for what is chosen, in the
 * words of what is chosen, and offers the way wider, never claiming there
 * is more: "[That is everything] in Exhaust & Downpipes shown for your
 * 2003 BMW M3." Shown for, not listed for: a car's wall holds parts whose
 * sellers state they fit and parts off the same model, which may not, so
 * the end claims no more fit than its cards do (night review, finding 8).
 * The first way is the next thing to press (black); the rest
 * are outlined. With nothing narrowed by whose, the way wider is the
 * Marketplace, where a part can be searched for and filtered.
 */
export function wallEnd(
  state: WallState,
  { what, car }: { /** The part type's full name, else the kind's. */ what: string | null; car: string | null }
): { said: SaidPiece[]; wider: Wider[] } {
  const inWhat: SaidPiece[] = what ? [{ text: ` in ${what}` }] : [];
  if (state.whose !== "all") {
    const forCar = state.whose.startsWith("car:");
    const whom = forCar && car ? ` shown for your ${car}.` : " from the sellers you follow.";
    const wider: Wider[] = [
      { state: { ...state, whose: "all" }, label: what ? `See ${what} ${forCar ? "for every car" : "from everyone"}` : "See all parts" },
    ];
    if (state.cat) wider.push({ state: { ...state, cat: null, sub: null }, label: forCar ? "Everything for this car" : "Everything from them" });
    return { said: joined([{ text: "That is everything", strong: true }, ...inWhat, { text: whom }]), wider };
  }
  if (state.cat) {
    const wider: Wider[] = [];
    if (state.sub) wider.push({ state: { ...state, sub: null }, label: "Every part type" });
    wider.push({ href: categoryHref({}, state.cat, state.sub ?? undefined), label: "Open in Marketplace" });
    return { said: joined([{ text: "That is everything", strong: true }, ...inWhat, { text: "." }]), wider };
  }
  return {
    said: [{ text: "That is every part", strong: true }, { text: " for sale right now." }],
    wider: [{ href: marketplaceHref({}), label: "Search and filter in Marketplace" }],
  };
}
