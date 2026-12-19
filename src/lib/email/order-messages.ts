/**
 * The words of each order email (report five #116, OS-W41). Pure: the drain
 * (src/lib/order-emails.ts) loads the order and calls these.
 *
 * Each says what happened and links to the order. None carries a message, a
 * dispute's text or an address: anything a member wrote (a part's title, a
 * tracking number) is escaped in the HTML and kept to one line in the
 * subject. Each ends with one line saying why it was sent and where the
 * settings are. Guests get no link of ours: they are pointed to the order link
 * they were emailed when they paid (the existing guest access flow).
 *
 * The HTML is the one email template (./layout.ts, 7.3d); the plain text
 * says the same words.
 */

import { escapeHtml, mailHtml, statementOf, type MailBlock, type MailRow } from "./layout";

export { escapeHtml };

export type OrderEmailKind =
  | "order_sold"
  | "order_paid"
  | "order_shipped"
  | "order_delivered"
  | "receipt_auto_confirmed"
  | "order_disputed"
  | "dispute_resolved"
  | "admin_action"
  | "order_refunded"
  | "payout_setup_reminder"
  | "order_cancelled"
  | "order_partially_refunded"
  | "dispatch_reminder";

export type OrderEmailFacts = {
  orderId: string;
  /** The first item's title, as the seller wrote it (escaped here). */
  title: string | null;
  itemCount: number;
  totalCents: number;
  /** The order's currency (ISO 4217). */
  currency: string;
  /** For a payout-setup reminder: how many unpaid sales it covers. */
  saleCount?: number;
  dispatchBy: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  /** True when the order was refunded because the seller's payouts weren't set up in 14 days. */
  payoutDeadlineRefund: boolean;
  /** True when this email goes to the order's buyer; false, to its seller. */
  buyer: boolean;
  /** True when the "refund" is a card dispute the buyer's bank decided against the sale: the bank returns the money, DRVN does not. */
  chargebackLost: boolean;
  /** True for a payment that arrived after its checkout had ended (orders.refund_cause late_capture). Only the buyer is emailed. */
  lateCaptureRefund?: boolean;
  /** True when the dispute on the order is a card dispute raised through the buyer's bank, not a problem reported on DRVN. */
  cardDispute: boolean;
  /** Everything refunded on the order so far. */
  refundedCents: number;
  /** Why DRVN itself cancelled the order, when it did; null when a person did, whose reason is never quoted. */
  cancelledBecause: "timeout" | "abandoned" | null;
  /** The buyer collects it from the seller: nothing is dispatched or tracked. */
  isCollection?: boolean;
  /** For a collection: the day the seller should make it available by (orders.available_by). */
  availableBy?: string | null;
  /** The seller's own handling time in business days (seller_fulfillment_profiles), when known. */
  handlingDays?: number | null;
  /** The seller's handling time couldn't be read: the email names no time rather than guess one. */
  handlingUnread?: boolean;
  /** For a delivered order's seller: when its payout clears, as the database stamped it from the payout setting (transfer_intents.available_at). */
  payoutAt?: string | null;
  /** The receipt's lines: each part and its price. */
  items?: { title: string | null; cents: number }[];
  /** What the buyer paid for shipping. */
  shippingCents?: number;
};

/**
 * Third review, finding 8: an order's recorded cause says why it was
 * refunded, never that the money is still back: a provider can fail a refund
 * after it settled, which takes its cents off the order again. So every email
 * about a whole refund DRVN makes waits for the balance. A card dispute the
 * bank decided is the bank's money to return, not a refund of ours.
 */
export function refundIncomplete(kind: OrderEmailKind, facts: Pick<OrderEmailFacts, "chargebackLost" | "refundedCents" | "totalCents">): boolean {
  return kind === "order_refunded" && !facts.chargebackLost && facts.refundedCents < facts.totalCents;
}

export type RenderedEmail = { subject: string; text: string; html: string };

/** One line, no control characters, at most `max` characters. */
export function oneLine(value: string | null | undefined, max = 80): string {
  const flat = String(value ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export function orderRef(orderId: string): string {
  return orderId.slice(0, 8).toUpperCase();
}

export function money(cents: number, currency: string): string {
  const code = /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : "USD";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: code, maximumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}

const day = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(iso)) : null;

/** "Intake manifold" or "Intake manifold and 2 more". */
function what(facts: OrderEmailFacts): string {
  const title = oneLine(facts.title, 60) || "your part";
  return facts.itemCount > 1 ? `${title} and ${facts.itemCount - 1} more` : title;
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "within three business days": the seller's own handling time, or the database's default of 3 (orders' dispatch-by rule: at least 1, at most 10). */
function within(days: number | null | undefined): string {
  const n = Math.min(Math.max(Math.round(days ?? 3), 1), 10);
  return `within ${NUMBER_WORDS[n]} business ${n === 1 ? "day" : "days"}`;
}

/** " by Dec 3", " within three business days", or nothing when the seller's time couldn't be read. */
function when(by: string | null, facts: OrderEmailFacts): string {
  if (by) return ` by ${by}`;
  return facts.handlingUnread ? "" : ` ${within(facts.handlingDays)}`;
}

/** The receipt's lines: each part, shipping, the total. */
function receiptRows(facts: OrderEmailFacts): MailRow[] {
  const items = (facts.items ?? []).map((item) => ({ label: oneLine(item.title, 60) || "Your part", value: money(item.cents, facts.currency) }));
  const shipping = facts.isCollection
    ? { label: "Collection", value: "Free" }
    : { label: "Shipping", value: (facts.shippingCents ?? 0) > 0 ? money(facts.shippingCents ?? 0, facts.currency) : "Free" };
  return [...items, shipping, { label: "Total", value: money(facts.totalCents, facts.currency), strong: true }];
}

/** `rows` sit after the first line: the receipt's parts, shipping and total. */
type Body = { subject: string; lines: string[]; rows?: MailRow[] };

function body(kind: OrderEmailKind, facts: OrderEmailFacts): Body {
  const ref = orderRef(facts.orderId);
  const item = what(facts);
  switch (kind) {
    case "order_sold": {
      const sold = `${item} sold for ${money(facts.totalCents, facts.currency)} (order ${ref}).`;
      if (facts.isCollection) {
        const by = day(facts.availableBy ?? null);
        return {
          subject: `Sold: ${item}`,
          lines: [sold, `Have it ready for pickup${when(by, facts)}, and mark it ready on the order.`],
        };
      }
      const by = day(facts.dispatchBy);
      return {
        subject: `Sold: ${item}`,
        lines: [sold, `Dispatch it${when(by, facts)}, and add the tracking on the order.`],
      };
    }
    case "order_paid":
      // Nothing here promises a dispatch email: the buyer can turn those off.
      return {
        subject: `Your receipt for order ${ref}`,
        lines: [
          // The parts and the total are the lines under it: said once.
          "Here's what you paid:",
          facts.isCollection
            ? "The seller makes it available for pickup next, and the order shows when it's ready."
            : "The seller dispatches it next, and the order shows when it's on its way.",
        ],
        rows: receiptRows(facts),
      };
    case "order_shipped": {
      const tracking = [oneLine(facts.carrier, 40), oneLine(facts.trackingNumber, 60)].filter(Boolean).join(" ");
      return {
        subject: `On its way: ${item}`,
        lines: [`${item} has been dispatched (order ${ref}).`, tracking ? `Tracking: ${tracking}.` : "The seller hasn't added tracking."],
      };
    }
    case "order_delivered": {
      const clears = day(facts.payoutAt ?? null);
      return {
        subject: facts.isCollection ? `Collected: ${item}` : `Delivered: ${item}`,
        lines: [
          facts.isCollection ? `${item} was collected (order ${ref}).` : `${item} has been delivered (order ${ref}).`,
          clears ? `Your payout for it clears ${clears}.` : "Your payout follows the payout schedule shown on the order.",
        ],
      };
    }
    case "receipt_auto_confirmed":
      return {
        subject: `Order ${ref} is confirmed as received`,
        lines: [`We've marked ${item} as received (order ${ref}), as the delivery window has passed.`, "If something is wrong with it, open the order and tell us."],
      };
    case "order_disputed":
      return facts.cardDispute
        ? {
            subject: `A card dispute was opened on order ${ref}`,
            lines: [`The buyer's bank opened a card dispute on ${item} (order ${ref}).`, "The bank decides it, and the payout for this order waits until it does. Open the order to see where it stands."],
          }
        : {
            subject: `A problem was reported with order ${ref}`,
            lines: [`The buyer reported a problem with ${item} (order ${ref}).`, "Open the order to see it and reply."],
          };
    case "dispute_resolved":
      return facts.cardDispute
        ? {
            subject: `The card dispute on order ${ref} is closed`,
            lines: [`The card dispute on ${item} (order ${ref}) has been closed by the bank.`, "Open the order to see the outcome."],
          }
        : {
            subject: `The problem with order ${ref} is resolved`,
            lines: [`The reported problem with ${item} (order ${ref}) has been resolved.`, "Open the order to see the outcome."],
          };
    case "admin_action":
      return {
        subject: `DRVN support changed order ${ref}`,
        lines: [`DRVN support made a change to order ${ref} (${item}).`, "Open the order to see what changed."],
      };
    case "order_refunded":
      // No caller can say money is back that isn't.
      if (refundIncomplete(kind, facts)) throw new Error("The refund is not complete");
      // Review finding 3: a payment that arrived after checkout had ended,
      // returned. There was never a sale to refund.
      if (facts.lateCaptureRefund) {
        return {
          subject: `Your payment for order ${ref} was refunded`,
          lines: [`Your payment for ${item} arrived after checkout ended.`, "It was returned to the card you used; banks usually show it within 5–10 business days."],
        };
      }
      // A card dispute the bank decided for the buyer is recorded as a refund,
      // but DRVN sends no money: the bank already took it back (work review
      // #147). Nobody is told a refund is on its way.
      if (facts.chargebackLost) {
        return facts.buyer
          ? {
              subject: `Your card dispute on order ${ref} was decided`,
              lines: [`Your bank decided the card dispute on ${item} (order ${ref}) in your favour, and the order is closed.`, "The money comes back from your bank, on your bank's own timing. DRVN is not sending a separate refund."],
            }
          : {
              subject: `The card dispute on order ${ref} was decided for the buyer`,
              lines: [`The buyer's bank decided the card dispute on ${item} (order ${ref}) against the sale and took the payment back.`, "Open the order to see what this means for your payout."],
            };
      }
      return facts.payoutDeadlineRefund
        ? {
            subject: `Order ${ref} was refunded`,
            lines: [
              `Order ${ref} (${item}) was refunded in full because the seller's payouts weren't set up within 14 days of the sale.`,
              "The money goes back to the card it came from; banks usually show it within 5–10 business days.",
            ],
          }
        : {
            subject: `Order ${ref} was refunded`,
            lines: [`A refund was issued on order ${ref} (${item}).`, "The money goes back to the card it came from; banks usually show it within 5–10 business days."],
          };
    case "order_partially_refunded": {
      const sofar = `${money(facts.refundedCents, facts.currency)} of ${money(facts.totalCents, facts.currency)}`;
      return facts.buyer
        ? {
            subject: `Part of order ${ref} was refunded`,
            lines: [`A partial refund was issued on ${item} (order ${ref}): ${sofar} has been refunded so far.`, "The money goes back to the card it came from; banks usually show it within 5–10 business days."],
          }
        : {
            subject: `A partial refund was issued on order ${ref}`,
            lines: [`A partial refund was issued to the buyer on ${item} (order ${ref}): ${sofar} has been refunded so far.`, "Open the order to see what this means for your payout."],
          };
    }
    case "order_cancelled": {
      const why = facts.cancelledBecause === "timeout" ? " because checkout wasn't completed in time" : facts.cancelledBecause === "abandoned" ? " because checkout was left before paying" : "";
      return {
        subject: `Order ${ref} was cancelled`,
        lines: [
          `Order ${ref} (${item}) was cancelled${why}.`,
          facts.buyer ? "If a payment was taken, it is returned in full to the card it came from." : "Open the order to see where things stand.",
        ],
      };
    }
    case "dispatch_reminder": {
      const by = day(facts.dispatchBy);
      return {
        subject: `Due to be dispatched: ${item}`,
        lines: [
          by ? `${item} (order ${ref}) is due to be dispatched by ${by}.` : `${item} (order ${ref}) is due to be dispatched.`,
          "Once it's on its way, mark it dispatched on the order and add the tracking number.",
        ],
      };
    }
    case "payout_setup_reminder": {
      const others = Math.max((facts.saleCount ?? 1) - 1, 0);
      return {
        subject: others > 0 ? `Set up payouts to be paid for your ${others + 1} sales` : `Set up payouts to be paid for order ${ref}`,
        lines: [
          others > 0
            ? `You sold ${item} (order ${ref}) and ${others} other ${others === 1 ? "sale" : "sales"}, and your payouts aren't set up yet.`
            : `You sold ${item} (order ${ref}), and your payouts aren't set up yet.`,
          "Finish your payout setup within 14 days of each sale, or that sale is refunded to the buyer.",
        ],
      };
    }
  }
}

/**
 * The email for one outbox row. `origin` is the site's canonical origin;
 * `guest` is a buyer without an account, who gets no link from us.
 */
export function renderOrderEmail(kind: OrderEmailKind, facts: OrderEmailFacts, { origin, guest }: { origin: string; guest: boolean }): RenderedEmail {
  const { subject, lines, rows } = body(kind, facts);
  const orderUrl = `${origin}/orders/${facts.orderId}`;
  const settingsUrl = `${origin}/settings/notifications`;
  const action = guest
    ? "To see your order, use the order link we emailed you when you paid."
    : `See the order: ${orderUrl}`;
  const why = guest
    ? "You're getting this because it's about an order you placed on DRVN."
    : `You're getting this because it's about an order of yours on DRVN. Notification settings: ${settingsUrl}`;
  const [first, ...rest] = lines;
  const rowText = rows ? ["", ...rows.map((row) => `${row.label}: ${row.value}`), ""] : [];
  const text = [first, ...rowText, ...rest, "", action, "", "— DRVN", "", why].join("\n");
  const line = oneLine(subject, 120);
  const blocks: MailBlock[] = [
    { p: first },
    ...(rows ? [{ rows }] : []),
    ...rest.map((p) => ({ p })),
    guest ? { p: action } : { button: { label: "See the order", href: orderUrl } },
  ];
  const html = mailHtml({
    subject: line,
    preview: first,
    statement: statementOf(line),
    blocks,
    footer: guest
      ? [why]
      : ["You're getting this because it's about an order of yours on DRVN. ", { label: "Notification settings", href: settingsUrl }],
  });
  return { subject: line, text, html };
}
