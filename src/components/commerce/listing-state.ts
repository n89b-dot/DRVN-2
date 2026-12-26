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
  /** The member's own car the part came off, when they linked one. */
  sourceCar?: { slug: string; title: string } | null;
  /** How it ships ("+ $85 shipping · Pickup available"); null when unread. */
  delivery?: string | null;
};

/**
 * A seller's part in a word and its colour: the one set of names, on every
 * list a seller has of their own parts (Neil's ruling of 26 December 2026).
 * "Withdrawn", never "Archived" (ruling 16): Withdraw is the one name. A
 * live part with an offer waiting is "Under offer".
 */
export function listingState(row: Pick<ListingRowData, "status"> & { topOffer?: ListingRowData["topOffer"] }): { words: string; tone: StatusTone } {
  switch (row.status) {
    case "active":
      return row.topOffer ? { words: "Under offer", tone: "info" } : { words: "Live", tone: "ok" };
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
 * The way from a row to its offers. "See the offer" while a live one waits;
 * once offers have settled (or couldn't be read), the row still leads to
 * them, filtered to this part, so the history stays one tap away.
 */
export function listingOffersLink(row: Pick<ListingRowData, "id" | "status" | "topOffer" | "hasOffers">): { label: string; href: string } | null {
  const href = `/offers?role=received&listing=${row.id}`;
  if (row.topOffer && row.status === "active") return { label: "See the offer", href };
  if (row.hasOffers !== false) return { label: "See its offers", href };
  return null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * The one line of facts under a listing's state: what a seller decides on.
 * The top offer's amount is returned apart so the row can set it in bold.
 */
export function listingFacts(row: ListingRowData, now: number, timeZone: string): { offer: { cents: string; buyer: string } | null; facts: string[] } {
  const watching = row.watchers ? [plural(row.watchers, "watching", "watching")] : [];
  const views = [plural(row.views, "view")];
  const questions = row.unansweredQuestions ? [plural(row.unansweredQuestions, "question") + " to answer"] : [];
  switch (row.status) {
    case "active": {
      if (row.topOffer) {
        const left = row.expiresAt ? timeLeftSaid(row.expiresAt, now) : null;
        return {
          offer: { cents: formatPrice(row.topOffer.cents), buyer: row.topOffer.buyer },
          facts: [...(left ? [`ends in ${left}`] : []), ...views, ...watching, ...questions],
        };
      }
      return { offer: null, facts: [...views, ...watching, ...questions] };
    }
    case "reserved":
      return { offer: null, facts: ["A buyer is paying for it now — it frees itself if they don't"] };
    case "draft":
      return { offer: null, facts: ["Not public"] };
    case "paused":
      return { offer: null, facts: ["Hidden from the market", ...views] };
    case "archived":
      return { offer: null, facts: ["Off the market", ...(row.hasOffers === true ? ["its offers ended and the buyers were told"] : [])] };
    case "sold":
      // Orders unread: the chip's "Sold" is all that is known.
      if (row.sale === "unread") return { offer: null, facts: [] };
      return { offer: null, facts: [row.sale ? `Sold ${dateSaid(row.sale.at, timeZone, new Date(now))} for ${formatPrice(row.sale.cents)}` : "Sold off DRVN"] };
    case "removed":
      return { offer: null, facts: ["Taken down under DRVN's rules — the notice says why"] };
    default:
      return { offer: null, facts: [] };
  }
}
