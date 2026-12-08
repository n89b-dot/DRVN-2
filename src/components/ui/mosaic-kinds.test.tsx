import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/social/card-actions", () => ({
  CardEngagement: () => <div className="engage" />,
}));

import type { ListingCardData } from "./listing-card";
import { ListingMosaicCell, MosaicCell } from "./mosaic";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

// A card is a part or a car, and nothing else: posting is off (PRD 2026-12
// N-3), so there is no update card.
describe("mosaic card kinds", () => {
  it("labels a car and a part with the one kind badge", () => {
    for (const [kind, label] of [["car", "Build"], ["part", "For sale"]] as const) {
      const html = renderToStaticMarkup(
        <MosaicCell href="/x" size="sq" alt="" eyebrow={label} kind={kind} headline="2019 Volkswagen Golf R" />,
      );
      expect(html).toMatch(/class="mcell[ "]/);
      expect(html).toContain("mcell__kind");
      expect(text(html)).toContain(label);
    }
  });

  it("car: the car and its one dim line, no price", () => {
    const html = renderToStaticMarkup(
      <MosaicCell href="/cars/golf-r" size="sq" alt="2019 Volkswagen Golf R" eyebrow="Build" kind="car" headline="2019 Volkswagen Golf R" meta="Lapiz Blue" />,
    );
    const t = text(html);
    // The car is called what it is, once: no second line repeating it.
    expect(t.split("2019 Volkswagen Golf R")).toHaveLength(2);
    expect(t).toContain("Lapiz Blue");
    expect(html).not.toContain("mcell__price");
  });

  it("part: the price, the seller and the car it came off", () => {
    const listing = {
      id: "l1", title: "Stock exhaust", price_cents: 25000, condition: "used_good", cover_url: null,
      source_car_name: "2019 Volkswagen Golf R", seller: { name: "Dana" },
    } as unknown as ListingCardData;
    const html = renderToStaticMarkup(<ListingMosaicCell listing={listing} />);
    const t = text(html);
    expect(html).toContain("mcell__price");
    expect(t).toContain("$250");
    expect(t).toContain("Dana");
    expect(t).toContain("2019 Volkswagen Golf R");
    // A part with no source car simply has no car line.
    expect(text(renderToStaticMarkup(<ListingMosaicCell listing={{ ...listing, source_car_name: null }} />))).not.toContain("Golf R");
  });
});
