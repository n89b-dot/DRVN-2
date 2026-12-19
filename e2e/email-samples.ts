import { readFileSync } from "node:fs";
import { join } from "node:path";

import { authSample, type AuthSample } from "../src/lib/email/auth-templates";
import { renderDigest } from "../src/lib/email/digest-message";
import { renderOrderEmail, type OrderEmailFacts, type OrderEmailKind } from "../src/lib/email/order-messages";

/**
 * The emails drawn for review (7.3d), with sample values: every one goes
 * through the one template. Used by email-pictures.spec.ts.
 */
const ORIGIN = "https://drvn.example";
const TITLE = "Akrapovič Slip-On Line titanium exhaust";
// Three days from now at noon UTC, so no fixed date runs past.
const day = (n: number) => new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000 + n * 86_400_000 + 43_200_000).toISOString();

const facts: OrderEmailFacts = {
  orderId: "7f3c2a91-0000-4000-8000-000000000001",
  title: TITLE,
  itemCount: 1,
  totalCents: 215_000,
  currency: "USD",
  dispatchBy: day(3),
  carrier: "UPS",
  trackingNumber: "1Z999AA10123456784",
  payoutDeadlineRefund: false,
  buyer: false,
  chargebackLost: false,
  cardDispute: false,
  refundedCents: 0,
  cancelledBecause: null,
  items: [{ title: TITLE, cents: 207_500 }],
  shippingCents: 7_500,
};

const order = (kind: OrderEmailKind, over: Partial<OrderEmailFacts> = {}, guest = false) =>
  renderOrderEmail(kind, { ...facts, ...over }, { origin: ORIGIN, guest }).html;

const photo = (file: string) => `data:image/jpeg;base64,${readFileSync(join(process.cwd(), "public/seed", file)).toString("base64")}`;

const AUTH: AuthSample = {
  fields: { SiteURL: ORIGIN, TokenHash: "pkce_sample", RedirectTo: `${ORIGIN}/garage`, Email: "old@example.test", NewEmail: "new@example.test" },
  data: {},
};

export const EMAIL_SAMPLES: { name: string; html: () => string }[] = [
  { name: "sold", html: () => order("order_sold") },
  { name: "sold-collection", html: () => order("order_sold", { isCollection: true, dispatchBy: null, availableBy: day(3) }) },
  { name: "receipt", html: () => order("order_paid", { buyer: true }) },
  { name: "shipped", html: () => order("order_shipped", { buyer: true }) },
  { name: "delivered", html: () => order("order_delivered", { payoutAt: day(5) }) },
  // Refunded in full: the email is only written once the whole total is back (third review, finding 8).
  { name: "refunded-guest", html: () => order("order_refunded", { buyer: true, refundedCents: facts.totalCents }, true) },
  {
    name: "digest",
    html: () => renderDigest({
      search_name: "Giulia track parts",
      href: "/marketplace?q=giulia",
      match_count: 4,
      items: [
        { id: "l1", title: "KW Clubsport 3-way coilovers, used for 4,000 miles", price_cents: 189_000 },
        { id: "l2", title: "Forged monoblock wheels with Michelin Pilot Sport 4S tires, barely used", price_cents: 345_000 },
        { id: "l3", title: "Short shifter", price_cents: 18_500 },
      ],
    }, ORIGIN, new Map([["l1", photo("part-exhaust.jpg")], ["l2", photo("part-wheels.jpg")]])).html,
  },
  { name: "magic-link", html: () => authSample("magic-link", { ...AUTH, data: { drvn_auto_confirm_date: "21 December 2026", drvn_report_by_date: "20 January 2027", drvn_payout_date: "23 December 2026" } }) },
  { name: "confirm-signup", html: () => authSample("confirm-signup", AUTH) },
  { name: "recovery", html: () => authSample("recovery", AUTH) },
  { name: "email-change", html: () => authSample("email-change", AUTH) },
];
