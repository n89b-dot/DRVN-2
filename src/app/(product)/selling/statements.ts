import { plural } from "@/lib/format";

/**
 * What Selling's blocks say (Tuner 6.3a): each count said in words with its
 * plural right ("1 order", "2 orders"), and nothing counted said in words,
 * never a large zero. The page draws these; the words are tested here.
 */

/** A thing waiting on the seller: its count in black, then what it is for,
 *  and where it is answered (the whole phrase links there, finding 20). */
export type Waiting = { count: string; rest: string; href: string };

/** A count read, or null when its read failed. */
type Read = number | null;

const KINDS = [
  // Second review, finding 21: offers on their parts and counters on offers
  // they made are answered on different sides of Offers.
  { key: "offers", one: "offer", rest: "waiting on you", href: "/offers?role=received", name: "offers", none: "no offers waiting" },
  { key: "counters", one: "counteroffer", rest: "to answer", href: "/offers?role=made", name: "counteroffers", none: "no counteroffers to answer" },
  { key: "questions", one: "question", rest: "to answer", href: "/listings", name: "questions", none: "no questions to answer" },
  {
    key: "toDispatch",
    one: "order",
    rest: "to dispatch",
    href: "/orders?view=sales&status=paid",
    name: "orders to dispatch",
    none: "no orders to dispatch",
  },
] as const;

/** "a", "a and b", "a, b and c". */
function andList(words: string[]): string {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/**
 * What Needs you says. A failed read is never said as nothing waiting: what
 * loaded is shown, and what couldn't be checked is named.
 *   - nothing: every read worked and nothing waits.
 *   - waiting: the things waiting, each with its own way in;
 *     `unchecked` names any read that failed.
 *   - unchecked: nothing waits among what loaded, and some reads failed; `clear`
 *     says what was checked and is clear, when any was.
 */
export type NeedsYou =
  | { state: "nothing" }
  | { state: "waiting"; items: Waiting[]; unchecked: string | null }
  | { state: "unchecked"; unchecked: string; clear: string | null };

export function needsYou(counts: { offers: Read; counters: Read; questions: Read; toDispatch: Read }): NeedsYou {
  const items: Waiting[] = [];
  const failed: string[] = [];
  const clear: string[] = [];
  for (const kind of KINDS) {
    const n = counts[kind.key];
    if (n === null) failed.push(kind.name);
    else if (n > 0) items.push({ count: plural(n, kind.one), rest: kind.rest, href: kind.href });
    else clear.push(kind.none);
  }
  const unchecked = failed.length ? andList(failed) : null;
  if (items.length) return { state: "waiting", items, unchecked };
  if (!unchecked) return { state: "nothing" };
  const said = andList(clear);
  return { state: "unchecked", unchecked, clear: said ? `${said.charAt(0).toUpperCase()}${said.slice(1)}.` : null };
}

/** "1,240 views", "1 view": the views on live parts, in en-US digits. */
export function viewsSaid(views: number): string {
  return `${views.toLocaleString("en-US")} ${views === 1 ? "view" : "views"}`;
}

/** The line under Live listings. `views` is null when its read failed. */
export function liveLine(live: number, views: number | null, drafts: number): string {
  const draftWords = drafts > 0 ? plural(drafts, "draft") : null;
  if (live === 0) return draftWords ? `${draftWords} saved.` : "List the first part you took off.";
  const eyes = `Eyes on your parts: ${views === null ? "couldn't load" : views > 0 ? viewsSaid(views) : "none yet"}`;
  return draftWords ? `${eyes} · ${draftWords}` : eyes;
}

/** "4 parts", "1 part": a count of the seller's parts. */
export function partsSaid(n: number): string {
  return plural(n, "part");
}

/**
 * What Live listings and Sold say, from the register's tally, or null when
 * the tally could not be read: then each says it couldn't load, never
 * "Nothing for sale yet" to a seller who may have parts for sale.
 */
export type StockSaid = { kind: "failed" } | { kind: "none" } | { kind: "some"; said: string };

export function stockSaid(tally: { live: number; sold: number } | null): { live: StockSaid; sold: StockSaid } {
  if (!tally) return { live: { kind: "failed" }, sold: { kind: "failed" } };
  const one = (n: number): StockSaid => (n > 0 ? { kind: "some", said: partsSaid(n) } : { kind: "none" });
  return { live: one(tally.live), sold: one(tally.sold) };
}
