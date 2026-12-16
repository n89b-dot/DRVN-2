/**
 * Where the sell form keeps a member's unfinished listings in the browser
 * (Tuner 6.3e; the rules are in src/app/(product)/sell/kept-copy.ts). Shared
 * here so the sign-in page, reached by signing out, can forget every copy.
 *
 * One copy per starting place: a plain new listing, or a page begun from a
 * part, a car or the agent. Work begun in one place never overwrites or
 * removes another's.
 */
export const KEPT_PREFIX = "drvn:sell:kept:";

/** At most this many unfinished listings per member; the oldest goes first. */
export const KEPT_MOST = 5;

/** The key for a member's copy begun at `seed` ("" for a plain new listing). */
export function keptKey(userId: string, seed = ""): string {
  return `${KEPT_PREFIX}${userId}/${seed || "new"}`;
}

/** Every key of this member's copies in this browser. */
export function memberKeys(storage: Pick<Storage, "length" | "key">, userId: string): string[] {
  const mine = `${KEPT_PREFIX}${userId}/`;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.startsWith(mine)) keys.push(key);
  }
  return keys;
}

/** Forgets every kept copy in this browser. */
export function forgetEveryCopy(storage: Pick<Storage, "length" | "key" | "removeItem">): void {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.startsWith(KEPT_PREFIX)) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}
