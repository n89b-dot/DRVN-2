import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * One order: support decides money on this page, so a read that fails says
 * so in its block, never hides the negotiation, the delivery proof or the
 * Reopen dispute action. The negotiation's times are UTC and say so (7.3b).
 */

type Answer = { data: unknown; error: unknown };
const mocks = vi.hoisted(() => ({ tables: new Map<string, Answer>(), detail: null as unknown }));

function query(table: string) {
  const answer = () => mocks.tables.get(table) ?? { data: [], error: null };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "in"]) builder[method] = () => builder;
  builder.maybeSingle = async () => answer();
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(answer()).then(resolve, reject);
  return builder;
}

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
vi.mock("@/lib/admin/guard", () => ({ adminReadClient: async () => ({ from: (table: string) => query(table) }) }));
vi.mock("@/lib/admin/queries", () => ({ getOrderDetail: async () => mocks.detail }));
vi.mock("@/lib/admin/actions", () => ({
  adminAddNote: vi.fn(),
  adminForceRefund: vi.fn(),
  adminMessageParties: vi.fn(),
  adminReopenDispute: vi.fn(),
  adminRejectReturn: vi.fn(),
  adminResolveForSeller: vi.fn(),
  adminSettleReturn: vi.fn(),
}));
vi.mock("../../_components/action-dialog", () => ({
  ActionDialog: ({ trigger }: { trigger: ReactNode }) => <button>{trigger}</button>,
}));

const { default: AdminOrderPage } = await import("./page");

const order = {
  id: "order-1",
  status: "delivered",
  buyer_id: "buyer-1",
  seller_id: "seller-1",
  total_cents: 12000,
  refunded_cents: 0,
  platform_fee_cents: 1200,
  platform_fee_refunded_cents: 0,
  currency: "usd",
  created_at: "2026-11-01T10:00:00Z",
  shipped_at: "2026-11-02T10:00:00Z",
  delivered_at: "2026-11-05T10:00:00Z",
  is_collection: false,
};
const party = (id: string) => ({ id, username: id, displayName: id, suspendedAt: null, disputeCount: 0, orderCount: 1, salesCount: 1, payoutsEnabled: true, stripeAccountId: null });

const render = async () => {
  const html = renderToStaticMarkup(await AdminOrderPage({ params: Promise.resolve({ id: "order-1" }) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};
const failed = { data: null, error: { message: "timeout" } };

beforeEach(() => {
  mocks.detail = {
    order,
    items: [{ id: "i1", title: "Brembo GT front calipers", priceCents: 12000, listingId: null, conditionSnapshot: null, currentListing: null }],
    payment: null,
    transferIntent: null,
    buyer: party("buyer-1"),
    seller: party("seller-1"),
    messages: [],
    evidence: [],
    audit: [],
    timeline: [],
  };
  mocks.tables.clear();
  mocks.tables.set("orders", { data: { origin_offer_id: "offer-1" }, error: null });
  mocks.tables.set("offer_rounds", {
    data: [
      { round_no: 1, actor_role: "buyer", kind: "offer", amount_cents: 10000, created_at: "2026-10-31T22:43:00Z", actor_task_id: null, mandate_version: null },
      { round_no: 2, actor_role: "seller", kind: "counter", amount_cents: 12000, created_at: "2026-11-01T09:05:00Z", actor_task_id: "task-1", mandate_version: 3 },
    ],
    error: null,
  });
  mocks.tables.set("order_dispute_history", {
    data: [{ id: "h1", event: "resolved", kind: "in_app", category: "not_as_described", outcome: "seller_favoured", resolved_at: "2026-11-06T10:00:00Z", created_at: "2026-11-06T10:00:00Z", note: null }],
    error: null,
  });
  mocks.tables.set("delivery_proofs", { data: [], error: null });
});

describe("one order's reads (7.3b)", () => {
  it("shows the negotiation, with its times in UTC and saying so, and offers Reopen dispute", async () => {
    const text = await render();
    expect(text).toContain("Negotiation: 2 rounds, agent involved");
    expect(text).toContain("Oct 31, 10:43 PM UTC");
    expect(text).toContain("Reopen dispute");
  });

  it("says the rounds couldn't be read, rather than hiding the negotiation", async () => {
    mocks.tables.set("offer_rounds", failed);
    const text = await render();
    expect(text).toContain("This order came from an offer, but its rounds couldn't be read.");
    expect(text).not.toContain("Negotiation: ");
  });

  it("says it couldn't read whether the order came from an offer", async () => {
    mocks.tables.set("orders", failed);
    expect(await render()).toContain("Couldn't read whether this order came from an offer.");
  });

  it("when the dispute history can't be read, says so and offers no Reopen", async () => {
    mocks.tables.set("order_dispute_history", failed);
    const html = renderToStaticMarkup(await AdminOrderPage({ params: Promise.resolve({ id: "order-1" }) }));
    const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
    expect(text).toContain("Dispute history Couldn't read.");
    expect(text).toContain("whether this order can be reopened isn't known");
    expect(html).not.toContain("<button>Reopen dispute</button>");
  });

  it("offers to decide an escalated return, for its own amount or for the seller (review five, 8)", async () => {
    expect(await render()).not.toContain("Settle the return");
    mocks.tables.set("returns", { data: [{ id: "ret-1", refund_amount_cents: 12000, label_deduction_cents: 0 }], error: null });
    const text = await render();
    expect(text).toContain("Settle the return");
    expect(text).toContain("Decide for the seller");
  });

  it("says the return couldn't be read, rather than hiding its decision", async () => {
    mocks.tables.set("returns", failed);
    expect(await render()).toContain("Whether a return is waiting for support couldn't be read.");
  });

  it("says the delivery proof couldn't be read", async () => {
    mocks.tables.set("delivery_proofs", failed);
    expect(await render()).toContain("Delivery proof Couldn't read.");
  });

  it("says when it shipped with no dot after it when there is no carrier or tracking", async () => {
    const text = await render();
    expect(text).toMatch(/Shipped \d+d ago (?!·)/);
  });

  it("puts the carrier and tracking after the dot when there are", async () => {
    mocks.detail = { ...(mocks.detail as object), order: { ...order, carrier: "UPS", tracking_number: "1Z999" } };
    expect(await render()).toMatch(/Shipped \d+d ago · UPS 1Z999/);
  });
});

