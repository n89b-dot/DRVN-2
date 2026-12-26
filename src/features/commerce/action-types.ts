export type CommerceState = {
  error?: string;
  ok?: string;
  /** The outcome isn't known: it may have happened. Any other `error` means
   *  nothing was done. */
  unconfirmed?: true;
  /** Client-generated identity for retryable form submissions such as Q&A. */
  operationId?: string;
  /** Where to go next, e.g. the conversation a "Message seller" landed in. */
  href?: string;
  /** Set when the processor needs the buyer to confirm in the browser
   *  (Stripe Payment Element). The form swaps to the confirmation step. */
  payment?: CheckoutPayment;
};

/** The payment the server created. `amountCents` is what will be charged —
 *  the only total a checkout shows once it exists (RR-10). */
export type CheckoutPayment = {
  clientSecret: string;
  orderIds: string[];
  amountCents: number;
  /** OS-W17 (N485): what this payment is for, as the server reserved it —
   *  not the page-load cart. A part that sold meanwhile is missing here, and
   *  a changed price shows as the part's price, never as "Shipping". */
  breakdown?: CheckoutBreakdown;
};

export type CheckoutBreakdown = {
  goodsCents: number;
  shippingCents: number;
  /** Every part this payment is for, checked against what was reserved. No
   *  payment is offered without them (second review, finding 5). */
  lines: { id: string; title: string; priceCents: number }[];
  /** Parts in the cart that were not available, so aren't in this payment. */
  skipped?: string[];
  /** Parts in the cart that the buyer's own other checkout holds, so aren't
   *  in this payment either (walk-through issue 2). */
  held?: string[];
};

export type CheckoutOutcome = {
  error?: string;
  orderIds: string[];
  /** A null title is a part the buyer can't read (review finding 1). */
  purchased: { listingId: string; title: string | null }[];
  skipped: { listingId: string; title: string | null; reason: string }[];
  /** Async processor: the buyer still has to confirm in the browser. Orders
   *  stay pending and listings reserved until the webhook settles them. */
  payment?: CheckoutPayment;
  /** The parts are held and a payment exists, but what it is for couldn't be
   *  read back, so it isn't offered: that checkout is reopened instead. */
  unverified?: true;
};

export type ShippingDetails = {
  name: string;
  line1: string;
  line2: string | null;
  city: string;
  postcode: string;
  /** ISO 3166-1 alpha-2 code on new orders; see src/lib/geo/countries.ts. */
  country: string;
  /** The state: required in the US, Canada and Australia (`stateRequired`, src/lib/geo/address.ts), optional elsewhere. */
  state: string | null;
  phone: string | null;
  isCollection: boolean;
};
