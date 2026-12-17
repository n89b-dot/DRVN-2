import { renderToStaticMarkup } from "react-dom/server";
import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";

import type { DisputeQueueRow } from "@/lib/admin/queries";

/**
 * The dispute queue: each row opens its order from its title, and the buyer's
 * and seller's names open their own admin pages (8.2).
 */

const row: DisputeQueueRow = {
  orderId: "a1b2c3d4-0000-4000-8000-000000000001",
  disputedAt: "2026-12-10T00:00:00Z",
  ageDays: 6,
  overSla: true,
  escalated: false,
  buyerEscalated: false,
  category: "item_not_as_described",
  reason: "The left strut is bent.",
  totalCents: 189500,
  currency: "USD",
  refundOfferCents: null,
  buyer: { id: "buyer-1", username: "marisol", displayName: "Marisol" },
  seller: { id: "seller-1", username: "tommy", displayName: "Tommy" },
  title: "KW V3 coilover kit",
  transferred: false,
  purchasedGrade: null,
};

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/admin/queries", () => ({
  DISPUTE_SLA_DAYS: 4,
  DISPUTES_PAGE_SIZE: 50,
  getDisputeHeadline: async () => ({ openDisputes: 1, disputesOverSla: 1, oldestDisputeDays: 6 }),
  getDisputeQueue: async (scope: string) =>
    scope === "open" ? { rows: [row], total: 1, page: 0, hasMore: false } : { rows: [], total: 0, page: 0, hasMore: false },
}));

const { default: AdminDisputesPage } = await import("./page");

describe("the dispute queue (8.2)", () => {
  it("links the buyer and the seller to their admin pages, and the title to the order", async () => {
    const html = renderToStaticMarkup(await AdminDisputesPage({ searchParams: Promise.resolve({}) }));
    expect(html).toMatch(/<a[^>]*href="\/admin\/users\/buyer-1"[^>]*>[^<]*Marisol/);
    expect(html).toMatch(/<a[^>]*href="\/admin\/users\/seller-1"[^>]*>[^<]*Tommy/);
    expect(html).toMatch(/<a[^>]*href="\/admin\/orders\/a1b2c3d4-0000-4000-8000-000000000001"/);
    // No link inside another: the row is no longer one link round its names.
    expect(html).not.toMatch(/<a[^>]*>(?:(?!<\/a>)[\s\S])*<a /);
  });
});
