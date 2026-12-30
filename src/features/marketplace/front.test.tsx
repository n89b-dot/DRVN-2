import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/marketplace", useSearchParams: () => new URLSearchParams() }));
vi.mock("./view-events", () => ({ MarketplaceViewEvent: () => null }));
vi.mock("./save-search-button", () => ({ SaveSearchButton: () => null }));

import type { Front } from "@/lib/marketplace/front";
import { WAYS } from "@/lib/marketplace/ways";

import { MarketplaceFront } from "./front";

const draw = (front: Partial<Extract<Front, { status: "success" }>>, filters = {}, picked: { vehicle: string; make: string; model: string } | null = null) =>
  renderToStaticMarkup(<MarketplaceFront front={{ status: "success", total: null, totalIsCapped: false, empty: [], types: [], ways: [], shelves: [], ...front }} filters={filters} garage={[]} picked={picked} viewerId={null} />);

describe("the Marketplace's front (M-1)", () => {
  it("claims no fit of its own: the parts for your car, not parts that fit it", () => {
    const html = draw({});
    expect(html).toContain("See the parts for your car");
    expect(html).toContain('<p class="promo__label">Your car</p>');
    expect(html).not.toMatch(/fit your car|>Fit</);
  });

  it("leaves off a lowest price that could not be read, and keeps the card", () => {
    const html = draw({ ways: [{ way: WAYS[0], photo: null, fromCents: 12_00 }, { way: WAYS[1], photo: null, fromCents: null }] });
    expect(html).toContain("Making boost");
    expect(html.match(/From <b>/g)).toHaveLength(1);
  });

  it("says a count that is a floor as one", () => {
    expect(draw({ total: 100, totalIsCapped: true }, { vehicle: "1-2" }, { vehicle: "1-2", make: "BMW", model: "M3" })).toContain("100+ parts for");
  });
});
