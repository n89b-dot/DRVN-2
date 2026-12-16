/**
 * The figure an offer stands at now, which its page leads with: the offer
 * while it is open, the counter while one is live, and once it is settled the
 * last amount anyone moved to (an accepted offer's agreed price: the
 * counter a buyer accepted, or the offer a seller did).
 */
export function liveAmountCents(
  offer: { status: string; amount_cents: number; counter_amount_cents: number | null },
  rounds: { amount_cents: number | null }[] | null | undefined,
): number {
  if (offer.status === "open") return offer.amount_cents;
  if (offer.status === "countered") return offer.counter_amount_cents ?? offer.amount_cents;
  const lastPriced = [...(rounds ?? [])].reverse().find((round) => round.amount_cents != null)?.amount_cents;
  return lastPriced ?? offer.counter_amount_cents ?? offer.amount_cents;
}

/** "−10%": the amount against the asking price, or null when there is no gap to say. */
export function againstAsking(cents: number, askingCents: number | null | undefined): string | null {
  if (!askingCents || askingCents <= 0) return null;
  const gap = Math.round(((cents - askingCents) / askingCents) * 100);
  if (gap === 0) return null;
  return gap > 0 ? `+${gap}%` : `−${Math.abs(gap)}%`;
}
