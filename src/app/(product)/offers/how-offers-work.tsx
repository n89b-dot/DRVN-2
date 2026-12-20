import { Statement } from "@/components/ui";

/**
 * The five rules an offer follows, each true of the database today:
 *
 * - Three offers: `offer_open_core` and `offer_move_core` count the buyer's
 *   offers, counter-backs and below-minimum tries on a listing and refuse a
 *   fourth (OF001, `BUYER_OFFERS` in offer-history.ts).
 * - 72 hours: every open and every move sets `expires_at` to now + 72 hours.
 * - Never above asking: an offer or a counter over the price is refused (OF004).
 * - The private minimum: under `offer_effective_floor` the offer is declined
 *   at once (`below_minimum`), and nothing says why.
 * - Checkout: `offer_accept_begin` makes the order the offer goes to.
 *
 * Shown once: beside the list when no offer is open, and under the list on
 * a phone. Never under an open offer.
 */
export function HowOffersWork({ level = "h2" }: { level?: "h2" | "h3" }) {
  return (
    <section className="grid gap-4">
      <Statement as={level} size="s">
        How <strong>offers work.</strong>
      </Statement>
      <ul className="grid gap-2">
        <li>A buyer can make up to three offers on a listing.</li>
        <li>Each turn lasts 72 hours, then it expires.</li>
        <li>The seller may counter, never above asking.</li>
        <li>An offer under the seller&apos;s private minimum is declined automatically.</li>
        <li>An accepted offer goes to checkout for that order.</li>
      </ul>
    </section>
  );
}
