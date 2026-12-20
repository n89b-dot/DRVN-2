import { describe, expect, it } from "vitest";

import { escapeHtml, oneLine, renderOrderEmail, type OrderEmailFacts, type OrderEmailKind } from "./order-messages";

// Three days from now, at midnight UTC: no fixed calendar date to run past.
const DISPATCH_BY = new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000 + 3 * 86_400_000).toISOString();
const DISPATCH_DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(DISPATCH_BY));

const facts: OrderEmailFacts = {
  orderId: "a1b2c3d4-0000-4000-8000-000000000001",
  title: 'Turbo <script>alert(1)</script>\nCall 07123 "now"',
  itemCount: 1,
  totalCents: 45_000,
  currency: "USD",
  dispatchBy: DISPATCH_BY,
  carrier: "UPS",
  trackingNumber: "1Z<b>999",
  payoutDeadlineRefund: false,
  buyer: true,
  chargebackLost: false,
  cardDispute: false,
  refundedCents: 0,
  cancelledBecause: null,
};
/** A whole refund, with the money back. */
const refunded = { refundedCents: facts.totalCents };
const to = (kind: OrderEmailKind, over: Partial<OrderEmailFacts> = {}) => renderOrderEmail(kind, { ...facts, ...over }, { origin: "https://d.example", guest: false });
const KINDS: OrderEmailKind[] = ["order_sold", "order_paid", "order_shipped", "order_delivered", "receipt_auto_confirmed", "order_disputed", "dispute_resolved", "admin_action", "order_refunded", "payout_setup_reminder", "order_cancelled", "order_partially_refunded", "dispatch_reminder"];

describe("order emails say what happened, safely (OS-W41, report five #116)", () => {
  it.each(KINDS)("%s: one-line subject, escaped HTML, a link to the order and why it was sent", (kind) => {
    const email = renderOrderEmail(kind, { ...facts, ...refunded }, { origin: "https://drvn.example", guest: false });
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<b>999");
    expect(email.text).toContain("https://drvn.example/orders/a1b2c3d4-0000-4000-8000-000000000001");
    expect(email.text).toContain("Notification settings: https://drvn.example/settings/notifications");
    expect(email.html).toContain('href="https://drvn.example/settings/notifications"');
  });

  it("the sale email gives the dispatch deadline; the dispatch email the tracking", () => {
    expect(renderOrderEmail("order_sold", facts, { origin: "https://d.example", guest: false }).text).toContain(`Dispatch it by ${DISPATCH_DAY}`);
    expect(renderOrderEmail("order_shipped", facts, { origin: "https://d.example", guest: false }).text).toContain("Tracking: UPS 1Z<b>999.");
  });

  it("the day-14 refund says why; an ordinary refund doesn't", () => {
    expect(renderOrderEmail("order_refunded", { ...facts, ...refunded, payoutDeadlineRefund: true }, { origin: "https://d.example", guest: false }).text).toMatch(/payouts weren't set up within 14 days/);
    expect(renderOrderEmail("order_refunded", { ...facts, ...refunded }, { origin: "https://d.example", guest: false }).text).not.toMatch(/14 days/);
  });

  it("N1063: a card dispute the bank decided for the buyer tells nobody a refund is coming (work review #147)", () => {
    const buyer = to("order_refunded", { chargebackLost: true, buyer: true });
    const seller = to("order_refunded", { chargebackLost: true, buyer: false });
    for (const email of [buyer, seller]) {
      expect(email.text).not.toMatch(/refund was issued|5–10 business days|goes back to the card/);
      expect(email.subject).toMatch(/card dispute/);
    }
    expect(buyer.text).toMatch(/Your bank decided the card dispute .* in your favour/);
    expect(buyer.text).toContain("DRVN is not sending a separate refund");
    expect(seller.text).toMatch(/against the sale and took the payment back/);
    // An ordinary refund still says the money is on its way.
    expect(to("order_refunded", refunded).text).toContain("5–10 business days");
  });

  it("third review finding 8: no refund email can be written while the money isn't all back, whatever the cause", () => {
    for (const cause of [{}, { payoutDeadlineRefund: true }, { lateCaptureRefund: true }]) {
      for (const buyer of [true, false]) {
        expect(() => to("order_refunded", { ...cause, buyer, refundedCents: facts.totalCents - 1 })).toThrow("The refund is not complete");
        expect(to("order_refunded", { ...cause, buyer, ...refunded }).subject).toContain("refunded");
      }
    }
    // The bank's decision stands whatever DRVN has sent.
    expect(to("order_refunded", { chargebackLost: true }).subject).toContain("card dispute");
  });

  it("N1063: a partial refund gives the amount so far, to each side in its own words", () => {
    const buyer = to("order_partially_refunded", { refundedCents: 12_050, buyer: true });
    expect(buyer.subject).toMatch(/^Part of order A1B2C3D4 was refunded$/);
    expect(buyer.text).toContain("$120.50 of $450 has been refunded so far");
    expect(buyer.text).toContain("5–10 business days");
    const seller = to("order_partially_refunded", { refundedCents: 12_050, buyer: false });
    expect(seller.text).toContain("issued to the buyer");
    expect(seller.text).not.toContain("5–10 business days");
  });

  it("N1063: a cancelled order says so, with DRVN's own reason when DRVN cancelled it and never a person's", () => {
    expect(to("order_cancelled", { cancelledBecause: "timeout" }).text).toContain("was cancelled because checkout wasn't completed in time.");
    expect(to("order_cancelled", { cancelledBecause: "abandoned" }).text).toContain("was cancelled because checkout was left before paying.");
    const plain = to("order_cancelled");
    expect(plain.text).toMatch(/Order A1B2C3D4 \(.*\) was cancelled\.\n/);
    expect(plain.text).toContain("If a payment was taken, it is returned in full");
    expect(to("order_cancelled", { buyer: false }).text).not.toContain("If a payment was taken");
  });

  it("N1063: the dispatch reminder gives the date the order is due by", () => {
    const email = to("dispatch_reminder", { buyer: false });
    expect(email.subject).toMatch(/^Due to be dispatched: /);
    expect(email.text).toContain(`is due to be dispatched by ${DISPATCH_DAY}.`);
    expect(to("dispatch_reminder", { buyer: false, dispatchBy: null }).text).toContain("is due to be dispatched.");
  });

  it("N1063: a card dispute is not described as a problem the buyer reported on DRVN", () => {
    expect(to("order_disputed", { cardDispute: true, buyer: false }).text).toMatch(/The buyer's bank opened a card dispute/);
    expect(to("order_disputed", { cardDispute: true, buyer: false }).text).not.toMatch(/reply/);
    expect(to("dispute_resolved", { cardDispute: true }).subject).toMatch(/card dispute .* is closed/);
    expect(to("order_disputed", { buyer: false }).text).toContain("The buyer reported a problem");
  });

  it("a guest gets no link from us, only the way back through the order link they were sent", () => {
    const email = renderOrderEmail("order_paid", facts, { origin: "https://drvn.example", guest: true });
    expect(email.text).not.toContain("https://drvn.example");
    expect(email.html).not.toContain("href=");
    expect(email.text).toContain("use the order link we emailed you when you paid");
  });

  it("flattens and caps member text, and escapes every HTML special", () => {
    expect(oneLine("a\r\nb c\td", 80)).toBe("a b c d");
    expect(oneLine("x".repeat(100), 10)).toBe(`${"x".repeat(9)}…`);
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

describe("order emails say only what is true, in the one template (7.3d)", () => {
  it("a sale with no dispatch date gives the seller's own handling time, not always three days", () => {
    expect(to("order_sold", { dispatchBy: null, handlingDays: 5 }).text).toContain("Dispatch it within five business days, and add the tracking on the order.");
    expect(to("order_sold", { dispatchBy: null, handlingDays: 1 }).text).toContain("within one business day,");
    expect(to("order_sold", { dispatchBy: null, handlingDays: null }).text).toContain("within three business days,");
    // The seller's time couldn't be read: no time is named rather than the default guessed.
    expect(to("order_sold", { dispatchBy: null, handlingUnread: true }).text).toContain("Dispatch it, and add the tracking on the order.");
    expect(to("order_sold", { isCollection: true, availableBy: null, dispatchBy: null, handlingUnread: true }).text).toContain("Have it ready for pickup, and mark it ready on the order.");
  });

  it("a collection is never told to post, dispatch or track", () => {
    const sold = to("order_sold", { isCollection: true, dispatchBy: null, availableBy: DISPATCH_BY, buyer: false });
    expect(sold.text).toContain(`Have it ready for pickup by ${DISPATCH_DAY}, and mark it ready on the order.`);
    const paid = to("order_paid", { isCollection: true, dispatchBy: null });
    expect(paid.text).toContain("The seller makes it available for pickup next");
    expect(paid.text).toContain("Collection: Free");
    const collected = to("order_delivered", { isCollection: true, buyer: false });
    expect(collected.subject).toMatch(/^Collected: /);
    for (const email of [sold, paid, collected]) expect(email.text).not.toMatch(/dispatch|tracking|shipping/i);
  });

  it("the receipt promises no email the buyer may have turned off, and has its lines", () => {
    const paid = to("order_paid", { title: "Intake manifold", items: [{ title: "Intake manifold", cents: 41_000 }], shippingCents: 4_000 });
    expect(paid.text).not.toMatch(/we'll email/i);
    expect(paid.text).toContain("The seller dispatches it next, and the order shows when it's on its way.");
    expect(paid.text).toContain("Intake manifold: $410\nShipping: $40\nTotal: $450");
    expect(paid.html).toMatch(/Intake manifold<\/td>[\s\S]*\$410<\/td>/);
    expect(paid.html).toMatch(/Total<\/td>[\s\S]*\$450<\/td>/);
  });

  it("a delivered sale says when its payout clears, from the date the database stamped from the setting", () => {
    expect(to("order_delivered", { buyer: false, payoutAt: DISPATCH_BY }).text).toContain(`Your payout for it clears ${DISPATCH_DAY}.`);
    expect(to("order_delivered", { buyer: false, payoutAt: null }).text).toContain("Your payout follows the payout schedule shown on the order.");
  });

  it.each(KINDS)("%s: never the word update", (kind) => {
    const email = to(kind, refunded);
    expect(`${email.subject}\n${email.text}`).not.toMatch(/\bupdat/i);
  });

  it("support's change says changed, not updated", () => {
    expect(to("admin_action").subject).toBe("DRVN support changed order A1B2C3D4");
  });

  it("is the one template: a whole document with the wordmark, the two-tone statement, the black button, dark mode and the footer", () => {
    const { html } = to("order_shipped", { title: "Akrapovic exhaust" });
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain("@media (prefers-color-scheme: dark)");
    expect(html).toMatch(/DRVN<span class="x-dot"/);
    expect(html).toMatch(/<h1[^>]*><span class="x-ink"[^>]*>On its way:<\/span><span class="x-tone"[^>]*> Akrapovic exhaust<\/span><\/h1>/);
    expect(html).toMatch(/<a class="x-btn" href="https:\/\/d\.example\/orders\/[^"]+"[^>]*>See the order<\/a>/);
    expect(html).toContain("— DRVN");
    expect(html).toMatch(/class="x-foot[^>]*>You&#39;re getting this because it&#39;s about an order of yours on DRVN\. <a/);
  });
});
