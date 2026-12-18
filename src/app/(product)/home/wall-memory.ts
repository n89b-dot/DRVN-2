import type { ListingCardData } from "@/components/ui";

/**
 * What the wall had loaded, so Back to it puts the member where they were.
 *
 * Kept in this tab's memory only, under three things: the member, the
 * wall's address, and the browser's own key for the history entry. A fresh
 * visit is a new entry, so it starts fresh; Back and Forward return to the
 * same entry and find it. A reload empties it. A member's memory is dropped
 * as soon as another member keeps one, so it never outlives who was signed
 * in. Where the browser has no Navigation API there is no key, and every
 * visit starts fresh.
 */

export type Kept = {
  cards: ListingCardData[];
  cursor: string | null;
  incomplete: boolean;
  scrollY: number;
  /** The tile the member was looking at, and how far from the top of the
   *  window it was: Back puts that tile there again, however many fresh
   *  parts now lead the wall. */
  anchor?: { id: string; top: number } | null;
};

/** The most kept parts one read of their Save, Like and state takes; the
 *  wall reads the rest in further reads of this size. */
export const MARKS_MOST = 240;

/** The walls kept at once: one per entry the member could go back to. */
const MOST = 8;

const kept = new Map<string, Kept>();

type NavigationLike = { currentEntry?: { key?: string } | null };

/**
 * The key for the wall on screen now. Read after the page has drawn (in an
 * effect), when the history entry is the wall's own: while it is still
 * drawing, a forward visit is still on the entry it came from.
 */
export function wallMemoryKey(viewer: string, identity: string, href: string): string | null {
  const navigation = (globalThis as { navigation?: NavigationLike }).navigation;
  const entry = navigation?.currentEntry?.key;
  // The wall's identity too: a car removed or matched afresh since makes it
  // another wall, and nothing kept for the old one is shown on it.
  return entry ? `${viewer}|${entry}|${identity}|${href}` : null;
}

/** The wall kept under this key is not to be shown again. */
export function forgetWall(key: string | null): void {
  if (key) kept.delete(key);
}

export function recallWall(key: string | null): Kept | null {
  return key ? (kept.get(key) ?? null) : null;
}

export function keepWall(key: string | null, value: Kept): void {
  if (!key) return;
  const viewer = key.slice(0, key.indexOf("|"));
  for (const other of kept.keys())
    if (!other.startsWith(`${viewer}|`)) kept.delete(other);
  kept.delete(key);
  kept.set(key, value);
  while (kept.size > MOST) kept.delete(kept.keys().next().value as string);
}

/** For tests. */
export function forgetWalls(): void {
  kept.clear();
}
