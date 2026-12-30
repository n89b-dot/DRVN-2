import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/marketplace", useSearchParams: () => new URLSearchParams() }));
vi.mock("./view-events", () => ({ MarketplaceViewEvent: () => null }));
vi.mock("./save-search-button", () => ({ SaveSearchButton: ({ resume, params }: { resume?: boolean; params: Record<string, string> }) => <i>{`save ${JSON.stringify(params)} resume ${resume}`}</i> }));

import type { Front } from "@/lib/marketplace/front";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import { WAYS } from "@/lib/marketplace/ways";

import { MarketplaceFront } from "./front";

const draw = (front: Partial<Extract<Front, { status: "success" }>>, filters = {}, picked: { vehicle: string; make: string; model: string } | null = null, resumeSave = false) =>
  renderToStaticMarkup(<MarketplaceFront front={{ status: "success", total: null, totalIsCapped: false, types: [], ways: [], shelves: [], ...front }} filters={filters} garage={[]} owned={0} picked={picked} viewerId={null} resumeSave={resumeSave} />);

describe("the Marketplace's front (M-1)", () => {
  it("claims no fit of its own: the parts for your car, not parts that fit it", () => {
    const html = draw({});
    expect(html).toContain("See the parts for your car");
    expect(html).toContain('<p class="promo__label">Your car</p>');
    expect(html).toContain("Tell us what you drive and the page narrows to parts for it.");
    expect(html).not.toMatch(/fit your car|>Fit<|sellers list for it/);
  });

  it("opens every category for the car chosen, whatever it has parts in (M-13)", () => {
    const html = draw({ total: 0 }, { vehicle: "1-2" }, { vehicle: "1-2", make: "BMW", model: "M3" });
    const list = html.slice(html.indexOf('aria-label="Categories"'), html.indexOf("</ul>", html.indexOf('aria-label="Categories"')));
    expect([...list.matchAll(/href="([^"]+)"/g)].map(([, href]) => href)).toEqual(CATEGORIES.map(({ slug }) => `/marketplace/${slug}?vehicle=1-2`));
    expect(html).not.toContain("aria-disabled");
  });

  it("leaves off a lowest price that could not be read, and keeps the card", () => {
    const html = draw({ ways: [{ way: WAYS[0], photo: null, fromCents: 12_00 }, { way: WAYS[1], photo: null, fromCents: null }] });
    expect(html).toContain("Making boost");
    expect(html.match(/From <b>/g)).toHaveLength(1);
  });

  it("hands the return from signing in to the empty car's Save this search", () => {
    const golf = { vehicle: "1-2", make: "Volkswagen", model: "Golf" };
    const empty = (resume: boolean) => draw({ total: 0 }, { vehicle: "1-2" }, golf, resume).replaceAll("&quot;", '"');
    expect(empty(true)).toContain('save {"vehicle":"1-2"} resume true');
    expect(empty(false)).toContain('save {"vehicle":"1-2"} resume false');
  });

  it("says a count that is a floor as one", () => {
    expect(draw({ total: 100, totalIsCapped: true }, { vehicle: "1-2" }, { vehicle: "1-2", make: "BMW", model: "M3" })).toContain("100+ parts for");
  });
});
