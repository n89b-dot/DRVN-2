/**
 * An offer's history, oldest first, from its recorded rounds
 * (offer_rounds, migration 20261017150000). Each round is one move, so the
 * thread reads the negotiation as it happened instead of rebuilding it from
 * the offer row's columns — which can't show more than one counter.
 *
 * Who acted is named: You, Your agent, the other member ("Lena Park"), or
 * their agent ("Lena Park's agent"); "Buyer" or "Seller" only when the name
 * isn't known. Each line says the move and its figure in one sentence
 * ("Lena Park offered $1,300", "You countered at $1,400"), so the amount
 * is also on the entry for anything that wants it alone. A round an agent made carries `actor_task_id` (A2, 20261021100100),
 * and says so in a muted "via agent" on its timestamp line. Only the
 * viewer's own agent's rounds get a one-line reason.
 */

export type OfferRound = {
  round_no: number;
  actor_role: "buyer" | "seller" | "system";
  kind: "offer" | "counter" | "accept" | "decline" | "withdraw" | "expire" | "below_minimum";
  amount_cents: number | null;
  created_at: string;
  /** Set when an agent made the move (A2). */
  actor_task_id?: string | null;
};

export type OfferHistoryEntry = {
  label: string;
  at: string;
  amount?: number;
  /** The move was the agent's: shown as "· via agent". */
  viaAgent?: boolean;
  /** Why the viewer's own agent did it. Never shown for the other side. */
  reason?: string;
};

/** The viewer's own agent limits on this listing, for the reasons. */
export type HistoryMandate = {
  minimumCents: number | null;
  targetCents: number | null;
  style: "firm" | "balanced" | "flexible";
};

const BUYER_OFFERS = 3;

const STYLE_STEP: Record<HistoryMandate["style"], string> = {
  firm: "Firm moves a small step each round",
  balanced: "Balanced moves about half the gap each round",
  flexible: "Flexible meets buyers sooner",
};

const dollars = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

/**
 * The one line under the seller's own agent's counter. It is worked out from
 * the rounds and the limits the seller set, so it says only what the seller
 * can already see: their own minimum and target, and the buyer's numbers.
 */
function sellerAgentReason(
  round: OfferRound,
  { lastBuyer, lastOwn }: { lastBuyer: number | null; lastOwn: number | null },
  mandate: HistoryMandate,
): string | undefined {
  if (round.kind !== "counter" || round.amount_cents == null) return undefined;
  const amount = round.amount_cents;
  const minimum = mandate.minimumCents;
  if (minimum != null && amount <= minimum) return `Final counter at your ${dollars(minimum)} minimum.`;
  if (lastOwn == null) {
    const opened = mandate.targetCents != null && amount === mandate.targetCents ? `Opened at your ${dollars(amount)} target.` : `Opened at ${dollars(amount)}.`;
    if (lastBuyer == null || minimum == null) return opened;
    const gap = lastBuyer - minimum;
    return `${opened} Their ${dollars(lastBuyer)} is ${dollars(Math.abs(gap))} ${gap >= 0 ? "above" : "below"} your minimum.`;
  }
  return `Gave ground ${dollars(lastOwn - amount)} from ${dollars(lastOwn)}: ${STYLE_STEP[mandate.style]}.`;
}

/**
 * `incoming`: the viewer is the listing's seller. `endedReason`: the offer
 * row's ended_reason — why DRVN, not a party, ended it (N77, 20261107220700).
 */
export function offerHistoryFromRounds(
  rounds: OfferRound[],
  {
    incoming,
    mandate,
    endedReason,
    otherName: named,
  }: { incoming: boolean; mandate?: HistoryMandate | null; endedReason?: string | null; otherName?: string | null },
): OfferHistoryEntry[] {
  const viewerRole = incoming ? "seller" : "buyer";
  const otherName = named?.trim() || (incoming ? "Buyer" : "Seller");
  let buyerOffers = 0;
  let lastBuyer: number | null = null;
  let lastSeller: number | null = null;

  return [...rounds]
    .sort((a, b) => a.round_no - b.round_no)
    .map((round) => {
      const mine = round.actor_role === viewerRole;
      const viaAgent = Boolean(round.actor_task_id);
      const who = mine ? (viaAgent ? "Your agent" : "You") : viaAgent ? `${otherName}'s agent` : otherName;
      const at = round.created_at;
      const amount = round.amount_cents ?? undefined;
      const reason =
        mine && viaAgent && incoming && mandate
          ? sellerAgentReason(round, { lastBuyer, lastOwn: lastSeller }, mandate)
          : undefined;
      if (round.actor_role === "buyer" && ["offer", "counter", "below_minimum"].includes(round.kind)) buyerOffers++;
      // The buyer's last allowed offer says so: there is no fourth.
      const last = round.actor_role === "buyer" && buyerOffers === BUYER_OFFERS ? ` — offer ${BUYER_OFFERS} of ${BUYER_OFFERS}` : "";
      if (round.amount_cents != null && round.kind !== "below_minimum") {
        if (round.actor_role === "buyer") lastBuyer = round.amount_cents;
        if (round.actor_role === "seller") lastSeller = round.amount_cents;
      }

      const entry = (label: string, withAmount = false): OfferHistoryEntry => ({
        label,
        at,
        ...(withAmount && amount !== undefined ? { amount } : {}),
        ...(viaAgent ? { viaAgent } : {}),
        ...(reason ? { reason } : {}),
      });
      const figure = amount !== undefined ? dollars(amount) : "";
      switch (round.kind) {
        case "offer":
          return entry(figure ? `${who} offered ${figure}${last}` : `${who} made an offer${last}`, true);
        case "counter":
          return entry(figure ? `${who} countered at ${figure}${last}` : `${who} countered${last}`, true);
        case "accept":
          // A buyer accepting is always a counter they were sent.
          return entry(round.actor_role === "buyer" ? `${who} accepted the counter` : `${who} accepted`);
        case "decline":
          return entry(`${who} declined`);
        case "withdraw":
          // A withdrawal DRVN recorded is the seller withdrawing the listing
          // (withdraw_listing), never the buyer withdrawing the offer.
          if (round.actor_role === "system") {
            // Or the seller changing how the part ships (20261221140000).
            if (endedReason === "shipping_changed") {
              return entry(incoming ? "You changed how this part ships, so the offer ended" : "The seller changed how this part ships, so the offer ended");
            }
            if (endedReason !== "listing_withdrawn") return entry("The offer ended");
            return entry(incoming ? "You withdrew the listing, so the offer ended" : "The seller withdrew this listing, so the offer ended");
          }
          return entry(`${who} withdrew the offer`);
        case "expire":
          return entry("Offer expired unanswered");
        case "below_minimum":
          // The seller learns why; the buyer is never told the minimum.
          return entry(
            incoming
              ? `${who} offered ${figure}, declined automatically: below your minimum`
              : `You offered ${figure}, declined`,
            true,
          );
      }
    });
}
