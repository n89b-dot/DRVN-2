import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 8: a row's Publish and Relist carry the version from the
 * same read as the title, price and status the row shows, never one read
 * after it (which could belong to changes the seller never saw).
 */

const shown = vi.hoisted(() => ({
  more: [] as { id: string; version: string | null }[],
  statsCalls: [] as { register: string; offset: number }[],
  // Review finding 16: what the register's two reads say, by offset.
  statsAt: null as ((offset: number) => unknown[]) | null,
  tally: null as Record<string, number> | null,
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/lib/monitoring", () => ({ reportError: () => {} }));
vi.mock("@/lib/seller-page-reads", () => ({ offersForListings: async () => ({ rows: [], error: null }) }));
vi.mock("./listing-more", () => ({
  ListingMore: (props: { id: string; version: string | null }) => {
    shown.more.push({ id: props.id, version: props.version });
    return null;
  },
}));

const STATS = {
  id: "l1",
  title: "Old title the seller sees",
  part_number: null,
  price_cents: 12500,
  status: "draft",
  view_count: 0,
  created_at: "2026-12-17T09:00:00+00:00",
  source_car_id: null,
  cover_url: null,
  watch_count: 0,
  top_offer_cents: null,
  soonest_offer_expiry: null,
  unanswered_questions: 0,
  updated_at: "2026-12-17T09:00:00+00:00",
  total_count: 1,
};

vi.mock("@/lib/supabase/page-context", () => ({
  getViewer: async () => ({ id: "seller" }),
  getPageClient: async () => ({
    rpc: async (name: string, args: { p_register?: string; p_offset?: number }) => {
      if (name === "seller_listing_stats") {
        shown.statsCalls.push({ register: args.p_register ?? "", offset: args.p_offset ?? 0 });
        return { data: shown.statsAt ? shown.statsAt(args.p_offset ?? 0) : [STATS], error: null };
      }
      if (name === "seller_register_tally") return { data: [shown.tally ?? { all_count: 1, draft_count: 1 }], error: null };
      return { data: 0, error: null };
    },
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "limit", "order"]) builder[method] = () => builder;
      // A later read of the listing finds a newer version, saved elsewhere.
      const rows = table === "listings" ? [{ id: "l1", updated_at: "2026-12-17T09:05:00+00:00" }] : [];
      builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve);
      return builder;
    },
  }),
}));

const { default: ListingsPage } = await import("./page");

describe("My listings (round 9, finding 8)", () => {
  it("gives each row's More the version read with what the row shows", async () => {
    const html = renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Old title the seller sees");
    expect(shown.more).toEqual([{ id: "l1", version: "2026-12-17T09:00:00+00:00" }]);
  });
});

describe("Under offer, with an offer that ended before the sweep (review finding 16)", () => {
  it("expired offer clamps empty page two to page one", async () => {
    // The tally was read when 51 listings were under offer; by the time the
    // rows were read one offer had ended, so they come to 50 and page two is
    // empty. The page shows page one instead of an empty page.
    shown.tally = { all_count: 51, offer_count: 51 };
    shown.statsAt = (offset) => (offset === 0 ? [{ ...STATS, status: "active", top_offer_cents: 9000, total_count: 50 }] : []);
    shown.statsCalls.length = 0;
    const html = renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve({ register: "offer", page: "2" }) }));
    expect(shown.statsCalls).toEqual([
      { register: "offer", offset: 50 },
      { register: "offer", offset: 0 },
    ]);
    expect(html).toContain("Old title the seller sees");
    shown.tally = null;
    shown.statsAt = null;
  });

  it("asks for page one only once when it is empty too", async () => {
    shown.tally = { all_count: 51, offer_count: 51 };
    shown.statsAt = () => [];
    shown.statsCalls.length = 0;
    await ListingsPage({ searchParams: Promise.resolve({ register: "offer", page: "2" }) });
    expect(shown.statsCalls).toHaveLength(2);
    shown.tally = null;
    shown.statsAt = null;
  });
});
