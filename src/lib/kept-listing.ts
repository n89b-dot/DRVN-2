/**
 * Where the sell form keeps a member's unfinished listing in the browser
 * (Tuner 6.3e; the rules are in src/app/(product)/sell/kept-copy.ts). Shared
 * here so the sign-in page, reached by signing out, can forget every copy.
 */
export const KEPT_PREFIX = "drvn:sell:kept:";

export function keptKey(userId: string): string {
  return `${KEPT_PREFIX}${userId}`;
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
