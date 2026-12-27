import { dateSaid, timeLeftSaid } from "@/lib/format";
import { formatPrice } from "@/lib/marketplace/taxonomy";

import type { StatusTone } from "./order-status";

/** One of a seller's own parts, as their lists draw it (ListingRow). */
export type ListingRowData = {
  id: string;
  title: string;
  cover: string | null;
  status: string;
  priceCents: number;
  views: number;
  watchers: number;
  /** The best live offer and who made it. */
  topOffer: { cents: number; buyer: string } | null;
  /** When that same offer ends; null when it isn't known. */
  expiresAt: string | null;
  /** Any offer at all, live or past: Delete is refused, Withdraw ends them.
   *  null when the offers couldn't be read: treated as having offers. */
  hasOffers: boolean | null;
  /** The listing's version as this row shows it; null when unread. */
  version: string | null;
  unansweredQuestions: number;
  /** The order that bought it, for a sold listing sold on DRVN; null when
   *  none did, "unread" when the orders couldn't be read. */
  sale: { orderId: string; at: string; cents: number } | null | "unread";
};

/**
 * A seller's part in a word and its colour: the one set of names, on every
 * list a seller has of their own parts (Neil's ruling of 26 December 2026).
 * "Withdrawn", never "Archived" (ruling 16): Withdraw is the one name. A
 * live part with an offer waiting is "Has offer" (his word for it, 26
 * December 2026; it was "Under offer").
 */
export function listingState(row: Pick<ListingRowData, "status"> & { topOffer?: ListingRowData["topOffer"] }): { words: string; tone: StatusTone } {
  switch (row.status) {
    case "active":
      return row.topOffer ? { words: "Has offer", tone: "info" } : { words: "Live", tone: "ok" };
    case "reserved":
      return { words: "Reserved", tone: "warn" };
    case "sold":
      return { words: "Sold", tone: "ok" };
    case "removed":
      return { words: "Removed by DRVN", tone: "danger" };
    case "archived":
      return { words: "Withdrawn", tone: "quiet" };
    case "paused":
      return { words: "Paused", tone: "quiet" };
    default:
      return { words: "Draft", tone: "quiet" };
  }
}

/**
 * The one thing to do next on a part, when there is one: the row's only
 * button. Everything else a seller can do to it is in its round More.
 * A live offer is answered; a draft is finished; a sold part's order is
 * opened; a part DRVN removed has its notice read. `primary` is the black
 * button: someone is waiting on the seller.
 */
export function listingStep(row: Pick<ListingRowData, "id" | "status" | "topOffer" | "sale">): { label: string; href: string; primary?: boolean } | null {
  if (row.status === "active" && row.topOffer) return { label: "See the offer", href: `/offers?role=received&listing=${row.id}`, primary: true };
  if (row.status === "draft") return { label: "Finish listing", href: `/listings/${row.id}/edit` };
  if (row.status === "sold" && row.sale && row.sale !== "unread") return { label: "See the order", href: `/orders/${row.sale.orderId}` };
  if (row.status === "removed") return { label: "Read the notice", href: "/notifications" };
  return null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * What a row says under a part's price and state, in one grey line.
 *
 * `news` is what a seller decides on or needs to know: the top offer (its
 * amount returned apart, so the row can set it in bold), when it ends,
 * questions to answer, why a part is not on the market. `counts` are the
 * views and watchers: said only when there is no news, and only where the
 * row has the room (ListingRow).
 */
export function listingFacts(row: ListingRowData, now: number, timeZone: string): { offer: { cents: string; buyer: string } | null; news: string[]; counts: string[] } {
  const watching = row.watchers ? [plural(row.watchers, "watching", "watching")] : [];
  const views = [plural(row.views, "view")];
  const questions = row.unansweredQuestions ? [plural(row.unansweredQuestions, "question") + " to answer"] : [];
  switch (row.status) {
    case "active": {
      if (row.topOffer) {
        const left = row.expiresAt ? timeLeftSaid(row.expiresAt, now) : null;
        return {
          offer: { cents: formatPrice(row.topOffer.cents), buyer: row.topOffer.buyer },
          news: [...(left ? [`ends in ${left}`] : []), ...questions],
          counts: [],
        };
      }
      return { offer: null, news: questions, counts: [...views, ...watching] };
    }
    case "reserved":
      return { offer: null, news: ["A buyer is paying for it now"], counts: [] };
    case "draft":
      return { offer: null, news: ["Not public"], counts: [] };
    case "paused":
      return { offer: null, news: ["Hidden from the market"], counts: [] };
    case "archived":
      return { offer: null, news: ["Off the market", ...(row.hasOffers === true ? ["its offers ended and the buyers were told"] : [])], counts: [] };
    case "sold":
      // Orders unread: the chip's "Sold" is all that is known.
      if (row.sale === "unread") return { offer: null, news: [], counts: [] };
      return { offer: null, news: [row.sale ? `Sold ${dateSaid(row.sale.at, timeZone, new Date(now))} for ${formatPrice(row.sale.cents)}` : "Sold off DRVN"], counts: [] };
    case "removed":
      return { offer: null, news: ["Taken down under DRVN's rules — the notice says why"], counts: [] };
    default:
      return { offer: null, news: [], counts: [] };
  }
}
