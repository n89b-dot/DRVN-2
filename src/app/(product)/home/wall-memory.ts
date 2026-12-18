import type { ListingCardData } from "@/components/ui";

/**
 * What the wall had loaded, so Back to it puts the member where they were.
 *
 * Kept in this tab's memory only, under three things: the member, the
 * wall's address, and the browser's own key for the history entry. A fresh
 * visit is a new entry, so it starts fresh; Back and Forward return to the
 * same entry and find it. A reload empties it. A member's memory is dropped
 * as soon as another member keeps one, so it never outlives who was signed
 * in.
 *
 * The entry's key is the browser's own (the Navigation API), or, where it
 * has none, a random name the wall writes into the entry's history state
 * (with no address, so nothing navigates; Next keeps its own fields). Next
 * writes an entry's state afresh on a refresh, so the wall writes the name
 * back whenever it finds it gone. History holds only that name: what was
 * loaded stays in this tab's memory.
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

/** The field of an entry's history state that names it, where the browser can't. */
const ENTRY = "drvnHomeEntry";

/** The history entry's own name, if it has one yet. */
export function existingEntryKey(): string | null {
  if (typeof window === "undefined") return null;
  const native = (globalThis as { navigation?: NavigationLike }).navigation?.currentEntry?.key;
  if (native) return `navigation:${native}`;
  const named = (window.history.state as Record<string, unknown> | null)?.[ENTRY];
  return typeof named === "string" && named ? `history:${named}` : null;
}

/**
 * The history entry's name, given one if it has none: `again` (the name it
 * had) is written back where a refresh took it away. Only after the page
 * has drawn, when the entry is the wall's own. Null where history can't be
 * written: then every visit starts fresh.
 */
export function ensureEntryKey(again?: string | null): string | null {
  const current = existingEntryKey();
  if (current) return current;
  try {
    const id = again?.startsWith("history:") ? again.slice("history:".length) : crypto.randomUUID();
    window.history.replaceState({ ...(window.history.state as object | null), [ENTRY]: id }, "");
    return `history:${id}`;
  } catch {
    return null;
  }
}

/**
 * The key for the wall on screen now. With `name`, the entry is given a
 * name if it has none: only after the page has drawn (in an effect), when
 * the history entry is the wall's own; while it is still drawing, a forward
 * visit is still on the entry it came from. The wall's identity is in it
 * too: a car removed or matched afresh since makes it another wall, and
 * nothing kept for the old one is shown on it.
 */
export function wallMemoryKey(viewer: string, identity: string, href: string, name = false): string | null {
  const entry = name ? ensureEntryKey() : existingEntryKey();
  return entry ? `${viewer}|${entry}|${identity}|${href}` : null;
}

/** The wall kept under this key is not to be shown again. */
export function forgetWall(key: string | null): void {
  if (key) kept.delete(key);
}

/** The entry this key names, named again if a refresh took its name away
 *  (only while the page is still at the wall's own address). */
export function keepEntryName(key: string | null, href: string): void {
  if (!key || existingEntryKey() || typeof window === "undefined") return;
  if (`${window.location.pathname}${window.location.search}` !== href) return;
  ensureEntryKey(key.split("|")[1]);
}

/**
 * Whether the page just came by Back or Forward (a history traversal), to
 * this address: read once, by the wall as it is drawn. Listened for from
 * the first time Home's script loads, for the rest of the tab's life, so a
 * Back from a part's page is heard.
 */
let traversedTo: string | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    traversedTo = window.location.href;
  });
}
export function cameByHistory(): boolean {
  if (typeof window === "undefined" || traversedTo !== window.location.href) return false;
  traversedTo = null;
  return true;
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
