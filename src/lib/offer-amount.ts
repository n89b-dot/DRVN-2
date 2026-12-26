/**
 * The figure an offer stands at, whatever its state: the seller's counter
 * when one stands, else the buyer's latest offer. The database clears the
 * counter whenever the buyer moves (a counter-back or a new offer), and an
 * accepted offer's order is priced at `coalesce(counter, amount)`, so this is
 * the figure the order is charged at too. The offers list and the offer page
 * both lead with it.
 */
export function liveAmountCents(offer: { amount_cents: number; counter_amount_cents: number | null }): number {
  return offer.counter_amount_cents ?? offer.amount_cents;
}

/** "−10%": the amount against the asking price, or null when there is no gap to say. */
export function againstAsking(cents: number, askingCents: number | null | undefined): string | null {
  if (!askingCents || askingCents <= 0) return null;
  const gap = Math.round(((cents - askingCents) / askingCents) * 100);
  if (gap === 0) return null;
  return gap > 0 ? `+${gap}%` : `−${Math.abs(gap)}%`;
}

/** An offer above the asking price. The part page says it before anything is sent; the server says the same. */
export const OFFER_ABOVE_ASKING = "That's above the asking price — buy it now instead.";
