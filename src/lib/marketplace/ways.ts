import { readCents } from "@/lib/money";

/**
 * "More ways to shop" on the Marketplace's front: a fixed set of three, each
 * read from something a listing already records, so they fill as people list.
 * To change the set, change the rows.
 *
 * "Under $100" is the price filter. The other two are themes no single
 * filter covers: the part type a listing records, or the words of its own
 * title for a part filed under another type ("Making boost" finds
 * intercoolers by title, because their part type also holds radiators).
 * They are the `way` in the address (state.ts), so a theme is saved, shared
 * and narrowed like any other filter.
 */
type Theme = { label: string; subcategory: string; /** Any of these, in either case, and only as whole words (\m to \M): a brake booster is not a boost part. */ title: string };

export const THEMES = {
  boost: { label: "Making boost", subcategory: "turbo", title: "\\m((bi|twin)?turbos?|turbocharge(d|rs?)|intercoolers?|downpipes?|wastegates?|blow-?off|boost)\\M" },
  lights: { label: "Brighter nights", subcategory: "headlights", title: "\\m((head|tail|fog) ?lights?|bulbs?)\\M" },
} as const satisfies Record<string, Theme>;
export type ThemeKey = keyof typeof THEMES;

export function isTheme(value: string | undefined): value is ThemeKey {
  return value !== undefined && Object.hasOwn(THEMES, value);
}

/** A theme as a filter on listing rows, for PostgREST's `or`. */
export function themeFilter(key: ThemeKey): string {
  const { subcategory, title } = THEMES[key];
  // Quoted, with its backslashes doubled, so the pattern is one value.
  return `subcategory.eq.${subcategory},title.imatch."${title.replaceAll("\\", "\\\\")}"`;
}

/** The same rule on a part already read. */
export function inTheme(key: ThemeKey, part: { subcategory: string | null; title: string }): boolean {
  const { subcategory, title } = THEMES[key];
  // Postgres writes a word's start and end as \m and \M; here both are \b.
  return part.subcategory === subcategory || new RegExp(title.replace(/\\[mM]/g, "\\b"), "i").test(part.title);
}

export type Way = {
  key: string;
  icon: "tag" | "boost" | "lamp";
  name: string;
  line: string;
  /** What it opens. */
  filter: { max: string } | { way: ThemeKey };
  /** How many parts it needs before it is shown. */
  least: number;
};

export const WAYS: readonly Way[] = [
  { key: "under-100", icon: "tag", name: "Under $100", line: "The small parts that finish a build.", filter: { max: "100" }, least: 4 },
  { key: "boost", icon: "boost", name: THEMES.boost.label, line: "Turbos, intercoolers and the pipes between.", filter: { way: "boost" }, least: 4 },
  { key: "lights", icon: "lamp", name: THEMES.lights.label, line: "Headlights, tail lights and fogs.", filter: { way: "lights" }, least: 1 },
];

/** The price ranges offered over Just listed and in the Price filter. */
export type PriceRange = { min?: string; max?: string; label: string };
export const PRICE_RANGES: readonly PriceRange[] = [
  { max: "100", label: "Under $100" },
  { min: "100", max: "500", label: "$100–$500" },
  { min: "500", max: "1000", label: "$500–$1,000" },
  { min: "1000", label: "Over $1,000" },
];

export function inRange(range: PriceRange, cents: number): boolean {
  const [low, high] = [readCents(range.min), readCents(range.max)];
  return (low === null || cents >= low) && (high === null || cents <= high);
}

/** The words for a chosen price: a range's own name, or the two ends typed. */
export function priceWords(min: string | undefined, max: string | undefined): string | null {
  if (!min && !max) return null;
  const range = PRICE_RANGES.find((r) => (r.min ?? "") === (min ?? "") && (r.max ?? "") === (max ?? ""));
  if (range) return range.label;
  const money = (dollars: string) => `$${Number(dollars).toLocaleString("en-US")}`;
  return min && max ? `${money(min)}–${money(max)}` : min ? `Over ${money(min)}` : `Under ${money(max!)}`;
}

/** The part types on the front, in the order shown: what people building a
 *  car look for most, and none that only repeats a category. Chosen by
 *  judgement, never by counting the parts for sale. */
export const FRONT_TYPES = ["exhaust", "intake", "turbo", "coilovers", "pads-rotors", "seats", "steering", "spoilers"] as const;
/** Fewer types than this with a part, and the section is left out. */
export const FRONT_TYPES_LEAST = 4;
