import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { GarageSheet } from "./garage-data";

/**
 * Round 9, finding 20: the car's Overview never says nothing is listed off
 * it when the read of its listings failed.
 */

const rows = vi.hoisted(() => ({ failing: false }));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/marketplace/query", () => ({ fetchListings: vi.fn(async () => ({ status: "error" })), withViewerMarks: vi.fn() }));
vi.mock("./generation-picker", () => ({ GenerationPicker: () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order"]) chain[method] = () => chain;
      chain.limit = async () => (rows.failing ? { data: null, error: { message: "read failed" } } : { data: [], error: null });
      return chain;
    },
  }),
}));

const { GarageCarOverview } = await import("./focused-panels");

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
