/**
 * Small presentation helpers shared across DRVN pages.
 *
 * These are intentionally framework-agnostic and side-effect free so they can
 * be reused by the main app shell and the alternate home-page concepts.
 */

/** USD currency formatter (no decimals) used for listing prices. */
export const money = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 0,
  style: "currency",
});

/**
 * Joins conditional class names, dropping any falsy entries.
 *
 * @param classes - Class name strings or falsy values to filter out.
 * @returns A single space-separated className string.
 */
export function cx(...classes: (false | null | string | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

/** A person's initial where they have no photo: the first letter of their
 *  name (an "@" handle's first letter after the "@"), in capitals. One
 *  letter everywhere, so a person reads the same on every page. */
export function initialOf(name: string | null | undefined): string {
  const letter = Array.from((name ?? "").replace(/^[\s@]+/, ""))[0];
  return letter ? letter.toLocaleUpperCase() : "?";
}

/**
 * Human label for a person, never a bare UUID: display name, then @username,
 * then a "User a1b2c3d4" stub as the last resort for profiles with neither.
 */
export function personLabel(
  p: { displayName?: string | null; username?: string | null; id?: string | null } | null | undefined,
): string {
  if (!p) return "—";
  if (p.displayName) return p.displayName;
  if (p.username) return `@${p.username}`;
  return p.id ? `User ${p.id.slice(0, 8)}` : "—";
}

/**
 * True when personLabel(p) yields a fallback ("User a1b2c3d4" or "—") rather
 * than a real name — callers can style those recessive next to real names.
 */
export function isPersonStub(
  p: { displayName?: string | null; username?: string | null; id?: string | null } | null | undefined,
): boolean {
  return !p || (!p.displayName && !p.username);
}

/**
 * Currency for dashboard tiles: exact below $100k, compact above ("$1.23M",
 * "$456K") so seven-figure weeks still fit a KPI tile. Pair with the exact
 * figure in a `title` attribute — tables and CSV exports must never use this.
 */
export function formatMoneyCompact(cents: number): string {
  const dollars = cents / 100;
  if (Math.abs(dollars) < 100_000) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(dollars);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumSignificantDigits: 3,
  }).format(dollars);
}

/** "1 order", "3 orders" — count with a correctly pluralized unit. */
export function plural(n: number, unit: string, units?: string): string {
  return `${n} ${n === 1 ? unit : (units ?? `${unit}s`)}`;
}

/**
 * Converts a display name into a URL-safe slug fragment.
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Builds an inline style that layers a dark gradient scrim over a background
 * image, keeping foreground text legible on photographic cards/heroes.
 *
 * @param url - The image URL to use as the background.
 */
export function imageStyle(url: string) {
  return {
    backgroundImage: `linear-gradient(180deg, rgba(10,12,16,0.08), rgba(10,12,16,0.84)), url(${url})`,
  };
}

/** Relative time, coarse — a feed date is a feel, not a stamp. */
export function relativeTime(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/**
 * Time left until a moment, in words a person says: minutes under an hour,
 * hours up to two days, then days ("20 hours", "45 minutes", "3 days").
 * Rounded down, so it never promises more time than there is. Null once the
 * moment has passed.
 */
export function timeLeftSaid(until: string | number | Date, now: number = Date.now()): string | null {
  const ms = new Date(until).getTime() - now;
  if (!(ms > 0)) return null;
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (minutes < 60) return unit(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours <= 48) return unit(hours, "hour");
  return unit(Math.floor(hours / 24), "day");
}

/**
 * A clock time as a person reads it: "1:53 PM", never "01:53 PM". Messages
 * and Offers both say times this way. `timeZone` is the reader's when the
 * caller knows it; otherwise the runtime's.
 */
export function timeSaid(at: string | number | Date, timeZone?: string): string {
  return new Date(at).toLocaleTimeString(undefined, { timeZone, hour: "numeric", minute: "2-digit" });
}

/**
 * A short date as a person reads it: "Dec 11", with the year only when it
 * isn't this one ("Nov 24, 2025"), in the reader's zone when the caller
 * knows it. Your orders, Offers and Notifications all say dates this way.
 */
export function dateSaid(at: string | number | Date, timeZone?: string, now: Date = new Date()): string {
  const year = (d: Date) => d.toLocaleDateString("en-US", { timeZone, year: "numeric" });
  const date = new Date(at);
  return date.toLocaleDateString(undefined, {
    timeZone,
    month: "short",
    day: "numeric",
    ...(year(date) === year(now) ? {} : { year: "numeric" }),
  });
}

/** A day and a clock time: "Sep 24, 1:53 PM". */
export function dayTimeSaid(at: string | number | Date, timeZone?: string): string {
  return new Date(at).toLocaleString(undefined, { timeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** A day in full, as a sentence says it: "Thursday 18 December". In the
 *  reader's zone when the caller knows it. */
export function longDaySaid(at: string | number | Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long", day: "numeric", month: "long" }).format(new Date(at));
}

/** A day, short, as a row's grey line says it: "Thu 18 Dec". */
export function shortDaySaid(at: string | number | Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(new Date(at));
}

/** A date with no weekday: "16 Dec". */
export function dateSaid(at: string | number | Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short" }).format(new Date(at));
}
