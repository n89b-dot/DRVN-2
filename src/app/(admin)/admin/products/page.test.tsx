import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/**
 * Products' head counts every open review, whatever kind is chosen, and a
 * kind that leaves nothing says nothing matches (7.3b).
 */

const mocks = vi.hoisted(() => ({ openTotal: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/guard", () => ({ adminReadClient: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/admin/product-identity", async (original) => ({
  ...(await original<typeof import("@/lib/admin/product-identity")>()),
  getProductCoverage: async () => "failed",
  getIdentityReviews: async (scope: string, opts: { kind?: string } = {}) =>
    scope === "open" && !opts.kind
      ? { rows: [], total: mocks.openTotal, page: 0, hasMore: false }
      : { rows: [], total: 0, page: 0, hasMore: false },
}));
vi.mock("./review-list", () => ({ IdentityReviewList: () => <ul /> }));

const { default: AdminProductsPage } = await import("./page");
const { IDENTITY_REVIEW_KINDS } = await import("@/lib/admin/product-identity");

const render = async (searchParams: Record<string, string> = {}) => {
  const html = renderToStaticMarkup(await AdminProductsPage({ searchParams: Promise.resolve(searchParams) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};

describe("Products' head (7.3b)", () => {
  it("with a kind chosen that has none, still says every open review, and that nothing matches", async () => {
    mocks.openTotal = 3;
    const text = await render({ kind: IDENTITY_REVIEW_KINDS[0].kind });
    expect(text).toContain("3 to decide, oldest first.");
    expect(text).not.toContain("Nothing to decide");
    expect(text).toContain("Nothing matches");
  });

  it("says Nothing to decide only when no review is open", async () => {
    mocks.openTotal = 0;
    expect(await render()).toContain("Nothing to decide.");
  });
});
