import type { StatusTone } from "@/components/commerce";
import { dateSaid, timeLeftSaid } from "@/lib/format";
import { formatPrice } from "@/lib/payments/fee";

/** One of the seller's listings as My listings draws it. */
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
  /** When the soonest live offer ends. */
  expiresAt: string | null;
  /** Any offer at all, live or past: Delete is refused, Withdraw ends them. */
  hasOffers: boolean;
  unansweredQuestions: number;
  /** The order that bought it, for a sold listing sold on DRVN. */
  sale: { orderId: string; at: string; cents: number } | null;
};

/** The listing's state in a word and its colour. "Withdrawn", never
 *  "Archived" (ruling 16): Withdraw is the one name. */
export function listingState(row: Pick<ListingRowData, "status" | "topOffer">): { words: string; tone: StatusTone } {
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

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * The one line of facts under a listing's state: what a seller decides on.
 * The top offer's amount is returned apart so the page can set it in bold.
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
      return { offer: null, facts: ["Off the market", ...(row.hasOffers ? ["its offers ended and the buyers were told"] : [])] };
    case "sold":
      return { offer: null, facts: [row.sale ? `Sold ${dateSaid(row.sale.at, timeZone, new Date(now))} for ${formatPrice(row.sale.cents)}` : "Sold off DRVN"] };
    case "removed":
      return { offer: null, facts: ["Taken down under DRVN's rules — the notice says why"] };
    default:
      return { offer: null, facts: [] };
  }
}
