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
  // The rows' read fails (B15).
  statsFail: false,
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); }, useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/monitoring", () => ({ reportError: () => {} }));
vi.mock("@/lib/seller-page-reads", () => ({ offersForListings: async () => ({ rows: [], error: null }) }));
vi.mock("@/features/listings/listing-more", () => ({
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
        if (shown.statsFail) return { data: null, error: { message: "timeout" } };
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

describe("My listings draws the one row for a seller's own part", () => {
  it("is the shared row in a list, and a draft opens its editor from its photo and its title", async () => {
    const html = renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('<li class="listingrow" data-testid="listing-row" data-key="l1">');
    expect(html.match(/<a [^>]*href="\/listings\/l1\/edit"/g)).toHaveLength(3); // the photo, the title and Finish listing
    expect(html).toContain(">Finish listing</a>");
    expect(html).not.toContain('href="/listings/l1"');
    expect(html).toContain('<span class="said__now">Draft</span>');
    expect(html).toContain("Not public");
  });
});

describe("My listings when its read fails (B15)", () => {
  it("Try again reads the same filter, order and page again", async () => {
    shown.statsFail = true;
    try {
      const html = renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve({ register: "live", sort: "views", page: "3" }) }));
      expect(html).toContain("We couldn&#x27;t load your listings just now");
      expect(html).toContain('<a href="/listings?register=live&amp;sort=views&amp;page=3">Try again</a>');
    } finally {
      shown.statsFail = false;
    }
  });
});

describe("My listings sorts with the dropdown every member list uses (B15)", () => {
  it("is a select on the order the list is in, each choice a list address", async () => {
    const html = renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve({ sort: "views" }) }));
    expect(html).toMatch(/<label for="[^"]+" class="text-label text-ink-3">Sort<\/label><select id="[^"]+" aria-busy="false" class="ctl sortsel">/);
    expect(html).toMatch(/<option value="views" selected="">Views<\/option>/);
    expect(html.match(/<option /g)).toHaveLength(4);
    // The menu of links it replaces is gone.
    expect(html).not.toContain("Change the order");
  });
});

describe("Has offer, with an offer that ended before the sweep (review finding 16)", () => {
  it("the filter is called Has offer, and says so when it finds nothing (C3)", async () => {
    shown.tally = { all_count: 3, offer_count: 0 };
    shown.statsAt = () => [];
    const html = renderToStaticMarkup(await ListingsPage({ searchParams: Promise.resolve({ register: "offer" }) }));
    expect(html).toContain("Nothing with an offer");
    expect(html).toContain("Has offer");
    expect(html).not.toContain("Under offer");
    expect(html).not.toContain("under offer");
    shown.tally = null;
  });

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
