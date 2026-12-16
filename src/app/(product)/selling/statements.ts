import { plural } from "@/lib/format";

/**
 * What Selling's blocks say (Tuner 6.3a): each count said in words with its
 * plural right ("1 order", "2 orders"), and nothing counted said in words,
 * never a large zero. The page draws these; the words are tested here.
 */

/** A thing waiting on the seller: its count in black, then what it is for. */
export type Waiting = { count: string; rest: string; href: string };

export function waitingOnYou(counts: { offers: number; questions: number; toDispatch: number }): Waiting[] {
  const all = [
    { n: counts.offers, one: "offer", rest: "waiting on you", href: "/offers" },
    { n: counts.questions, one: "question", rest: "to answer", href: "/listings" },
    { n: counts.toDispatch, one: "order", rest: "to dispatch", href: "/orders?view=sales&status=paid" },
  ];
  return all.filter((item) => item.n > 0).map((item) => ({ count: plural(item.n, item.one), rest: item.rest, href: item.href }));
}

/** "1,240 views", "1 view": the views on live parts, in en-US digits. */
export function viewsSaid(views: number): string {
  return `${views.toLocaleString("en-US")} ${views === 1 ? "view" : "views"}`;
}

/** The line under Live listings. */
export function liveLine(live: number, views: number, drafts: number): string {
  const draftWords = drafts > 0 ? plural(drafts, "draft") : null;
  if (live === 0) return draftWords ? `${draftWords} saved.` : "List the first part you took off.";
  const eyes = `Eyes on your parts: ${views > 0 ? viewsSaid(views) : "none yet"}`;
  return draftWords ? `${eyes} · ${draftWords}` : eyes;
}

/** "4 parts", "1 part": a count of the seller's parts. */
export function partsSaid(n: number): string {
  return plural(n, "part");
}
