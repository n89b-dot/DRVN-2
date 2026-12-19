import type { StatusTone } from "@/components/commerce";
import { dateSaid, timeLeftSaid } from "@/lib/format";
import { offerUnexpired } from "@/lib/offer-live";
import { formatPrice } from "@/lib/payments/fee";
import { carTitle } from "@/lib/vehicles/label";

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
};

/** The member's own car a part came off, as its row names and links it;
 *  null when none is linked or it couldn't be read. */
export function sourceCarOf(
  car: { slug: string; year: number | null; make: string | null; model: string | null } | null | undefined,
): { slug: string; title: string } | null {
  const title = carTitle(car ? { year: car.year ?? undefined, make: car.make ?? undefined, model: car.model ?? undefined } : null);
  return car && title ? { slug: car.slug, title } : null;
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

type LiveOffer = {
  buyer_id: string;
  amount_cents: number;
  counter_amount_cents: number | null;
  status: string;
  expires_at: string | null;
};

/**
 * The best live offer on a listing: the highest amount on the table (a
 * counter's, once countered), and of equal ones the one ending first. Its
 * amount, its buyer and its end all come from this one offer, so the row
 * never pairs one buyer's amount with another's deadline. One whose end has
 * passed is out, though the database hasn't closed it yet (round 9, 18).
 */
export function topLiveOffer<T extends LiveOffer>(offers: readonly T[], now: number): T | null {
  let best: T | null = null;
  const amount = (o: LiveOffer) => o.counter_amount_cents ?? o.amount_cents;
  for (const offer of offers) {
    if (offer.status !== "open" && offer.status !== "countered") continue;
    if (!offerUnexpired(offer.expires_at, now)) continue;
    if (
      !best ||
      amount(offer) > amount(best) ||
      (amount(offer) === amount(best) && (offer.expires_at ?? "\uffff") < (best.expires_at ?? "\uffff"))
    ) {
      best = offer;
    }
  }
  return best;
}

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

/** A listing with questions waiting and how many. */
export type Asked = { id: string; title: string; count: number };

/**
 * The question alert's sentence and the way to the questions. A part is
 * named only when its waiting questions are all of them; one question is
 * "A buyer", more are "Buyers". With no listing known (the read failed) the
 * way is Notifications, where each question arrived.
 */
export function questionAlert(open: number, asked: Asked[]): { words: string; href: string; button: string } | null {
  if (open <= 0) return null;
  const only = asked.length === 1 && asked[0].count === open ? asked[0] : null;
  const who = open === 1 ? "A buyer asked" : "Buyers asked";
  const words = only ? `${who} about the ${only.title}.` : open === 1 ? `${who} about one of your listings.` : `${who} about your listings.`;
  return { words, href: asked[0] ? `/listings/${asked[0].id}` : "/notifications", button: open === 1 ? "Answer it" : "Answer them" };
}
