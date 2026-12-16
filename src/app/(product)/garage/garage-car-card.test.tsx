import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { GarageCarCard } from "./garage-car-card";
import type { GarageSheet } from "./garage-data";

const sheet = (over: Partial<GarageSheet> = {}): GarageSheet =>
  ({
    id: "car-1",
    slug: "golf-r",
    year: 2019,
    make: "Volkswagen",
    model: "Golf R",
    cover_image_url: null,
    cover_focal: { x: null, y: null },
    catalogued: true,
    mods: 5,
    partsLive: 1,
    partsSold: 0,
    partsHref: "/marketplace?vehicle=1-2&vyear=2019",
    ...over,
  }) as GarageSheet;

const links = (html: string) =>
  [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
    href: m[1].replace(/&amp;/g, "&"),
    text: m[2].replace(/<[^>]+>/g, "").trim(),
  }));

// G-7: the Garage's card for one of the member's cars.
describe("GarageCarCard (G-7)", () => {
  it("names the car as the link to Manage, with List a part and Manage", () => {
    const html = renderToStaticMarkup(<GarageCarCard sheet={sheet()} count={7} />);
    const named = links(html).filter((l) => l.text);
    expect(named).toEqual([
      { href: "/garage?car=car-1", text: "2019 Volkswagen Golf R" },
      { href: "/marketplace?vehicle=1-2&vyear=2019", text: "Shop them →" },
      { href: "/sell?car=car-1", text: "List a part" },
      { href: "/garage?car=car-1", text: "Manage →" },
    ]);
    expect(html).toMatch(/<h2[^>]*>.*2019 Volkswagen Golf R.*<\/h2>/);
  });

  it("says how many parts are listed for it in words, never as a large figure", () => {
    expect(renderToStaticMarkup(<GarageCarCard sheet={sheet()} count={7} />)).toContain("7 parts listed for it · ");
    expect(renderToStaticMarkup(<GarageCarCard sheet={sheet()} count={1} />)).toMatch(/1 part listed for it · <a[^>]*>Shop it →/);
    expect(renderToStaticMarkup(<GarageCarCard sheet={sheet()} count={150} />)).toContain("99+ parts listed for it");
    expect(renderToStaticMarkup(<GarageCarCard sheet={sheet()} count={0} />)).toMatch(/Nothing listed for it yet · <a[^>]*>Shop parts →/);
  });

  it("with no count (the read failed) keeps the link and says no number", () => {
    const html = renderToStaticMarkup(<GarageCarCard sheet={sheet()} />);
    expect(html).not.toMatch(/listed for it/);
    expect(links(html)).toContainEqual({ href: "/marketplace?vehicle=1-2&vyear=2019", text: "Shop parts for it →" });
  });

  it("a car the catalogue doesn't know has no count, and a link to its details", () => {
    const html = renderToStaticMarkup(<GarageCarCard sheet={sheet({ catalogued: false, partsHref: "/marketplace?fit=1" })} count={4} />);
    expect(html).not.toMatch(/listed for it|Shop/);
    expect(html).toContain("Not in the catalogue");
    expect(links(html)).toContainEqual({ href: "/garage/car-1/edit", text: "Check its make and model →" });
  });

  it("leaves zero facts out", () => {
    const html = renderToStaticMarkup(<GarageCarCard sheet={sheet({ mods: 1, partsLive: 0, partsSold: 0 })} count={2} />);
    expect(html).toContain("<b>1</b> mod");
    expect(html).not.toMatch(/for sale|sold/);
  });

  it("with no photo draws the grey block with the garage mark, and nothing on the photo", () => {
    const html = renderToStaticMarkup(<GarageCarCard sheet={sheet()} count={2} />);
    const photo = html.match(/<a[^>]*data-testid="garage-card-photo"[^>]*>([\s\S]*?)<\/a>/)![1];
    expect(photo).toContain('data-testid="no-photo"');
    expect(photo.replace(/<[^>]+>/g, "").trim()).toBe("");
  });
});
