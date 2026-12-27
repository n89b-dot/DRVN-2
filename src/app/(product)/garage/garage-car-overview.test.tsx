import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { GarageSheet } from "./garage-data";

/**
 * Round 9, finding 20: the car's Overview never says nothing is listed off
 * it when the read of its listings failed.
 */

type Offer = { listing_id: string; buyer_id: string; amount_cents: number; counter_amount_cents: number | null; status: string; expires_at: string | null };
const rows = vi.hoisted(() => ({
  failing: false,
  listings: [] as { id: string; title: string; price_cents: number; status: string; reserved_until: string | null }[],
  offers: [] as Offer[],
  offersFail: false,
  askedOffersFor: [] as string[][],
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/seller-page-reads", () => ({
  offersForListings: async (_client: unknown, ids: string[]) => {
    rows.askedOffersFor.push(ids);
    return rows.offersFail ? { rows: null, error: { message: "offers failed" } } : { rows: rows.offers, error: null };
  },
}));
vi.mock("@/lib/marketplace/query", () => ({ fetchListings: vi.fn(async () => ({ status: "error" })), withViewerMarks: vi.fn() }));
vi.mock("./generation-picker", () => ({ GenerationPicker: () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order"]) chain[method] = () => chain;
      chain.limit = async () =>
        rows.failing ? { data: null, error: { message: "read failed" } } : { data: table === "listings" ? rows.listings : [], error: null };
      return chain;
    },
  }),
}));

const { GarageCarOverview } = await import("./focused-panels");
const { reportError } = await import("@/lib/monitoring");

const sheet = {
  id: "car-1",
  make: "Mazda",
  model: "RX-7",
  year: 1993,
  generationId: 1,
  generationChoices: [],
  salesCents: 0,
  photoUrls: [],
  openOffers: 0,
  cover_image_url: "https://example.test/car.jpg",
  is_public: true,
  partsLive: 0,
  partsHeld: 0,
  mods: 0,
} as unknown as GarageSheet;
const render = async () => renderToStaticMarkup(await GarageCarOverview({ sheet, mods: [], viewerId: "owner" }));

describe("Garage car Overview, parts for sale (round 9, finding 20)", () => {
  it("a failed read says so, with Try again", async () => {
    rows.failing = true;
    const html = await render();
    expect(html).toContain("This car&#x27;s parts for sale didn&#x27;t load.");
    expect(html).toMatch(/<a[^>]*href="\/garage\?car=car-1&amp;view=overview"[^>]*>Try again<\/a>/);
    expect(html).not.toContain("Nothing listed off this car.");
  });

  it("read, with nothing listed, says so", async () => {
    rows.failing = false;
    const html = await render();
    expect(html).toContain("Nothing listed off this car.");
  });
});

/**
 * C3 (Neil, 26 December 2026): a part with an offer waiting says so in the
 * garage as it does on Selling and My listings, in his words: "Has offer".
 */
describe("Garage car Overview, a part with an offer waiting (C3)", () => {
  const live = { id: "l1", title: "Tomei Expreme Ti exhaust", price_cents: 115000, status: "active", reserved_until: null };
  const other = { id: "l2", title: "Bride Zeta III seat", price_cents: 90000, status: "active", reserved_until: null };
  const held = { id: "l3", title: "Volk TE37 wheels", price_cents: 240000, status: "reserved", reserved_until: "2999-01-01T00:00:00.000Z" };
  const offer: Offer = { listing_id: "l1", buyer_id: "b1", amount_cents: 100000, counter_amount_cents: null, status: "open", expires_at: "2999-01-01T00:00:00.000Z" };
  const state = (html: string, title: string) => html.slice(html.indexOf(title)).match(/class="said__now">([^<]+)</)?.[1];

  it("says Has offer for the part with a live offer, and Live for the one without", async () => {
    Object.assign(rows, { failing: false, listings: [live, other, held], offers: [offer], offersFail: false, askedOffersFor: [] });
    const html = await render();
    expect(state(html, live.title)).toBe("Has offer");
    expect(state(html, other.title)).toBe("Live");
    expect(state(html, held.title)).toBe("Reserved");
    // Only the live parts are asked about, in one read.
    expect(rows.askedOffersFor).toEqual([["l1", "l2"]]);
    // Read-only still: the row has nothing to press.
    expect(html).not.toContain("See the offer");
  });

  it("an offer that has ended, or was turned down, is not an offer waiting", async () => {
    Object.assign(rows, { listings: [live], offersFail: false });
    rows.offers = [{ ...offer, expires_at: "2000-01-01T00:00:00.000Z" }];
    expect(state(await render(), live.title)).toBe("Live");
    rows.offers = [{ ...offer, status: "declined" }];
    expect(state(await render(), live.title)).toBe("Live");
  });

  it("offers that can't be read: the row says Live, and nothing is listed as missing", async () => {
    Object.assign(rows, { listings: [live], offers: [offer], offersFail: true });
    vi.mocked(reportError).mockClear();
    const html = await render();
    expect(state(html, live.title)).toBe("Live");
    expect(html).not.toContain("didn&#x27;t load");
    expect(reportError).toHaveBeenCalledWith("[garage] this car's offers failed to load", { message: "offers failed" });
  });

  it("with nothing live, no offers are read", async () => {
    Object.assign(rows, { listings: [held], offers: [], offersFail: false, askedOffersFor: [] });
    await render();
    expect(rows.askedOffersFor).toEqual([]);
  });
});
