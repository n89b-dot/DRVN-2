import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { VehicleSummary } from "@/components/ui/vehicle-card";

import { CarBand, type CarBandChoice } from "./car-band";

const golf: VehicleSummary = { id: "c1", slug: "golf-r-2019", year: 2019, make: "Volkswagen", model: "Golf R", cover_image_url: "https://example.test/golf.jpg" };
const giulia: VehicleSummary = { id: "c2", slug: "giulia-2019", year: 2019, make: "Alfa Romeo", model: "Giulia Quadrifoglio", cover_image_url: null };

const draw = (cars: VehicleSummary[], chosen: CarBandChoice = "all") =>
  renderToStaticMarkup(<CarBand cars={cars} chosen={chosen} hrefFor={(choice) => `/home?whose=${choice}`} onChoose={() => {}} />);
const links = (html: string) =>
  [...html.matchAll(/<a([^>]*)>(.*?)<\/a>/g)].map(([, attributes, inner]) => ({
    current: attributes.includes('aria-current="true"'),
    // The full name: the phone's short one is a second span beside it.
    text: inner.replace(/<span class="carband__name carband__short">.*?<\/span>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    short: inner.match(/<span class="carband__name carband__short">(.*?)<\/span>/)?.[1] ?? null,
    label: attributes.match(/aria-label="([^"]*)"/)?.[1] ?? null,
  }));

describe("CarBand", () => {
  it("lists All parts, each car by its full name, then Following", () => {
    expect(links(draw([golf, giulia])).map((b) => b.text)).toEqual([
      "All parts",
      "2019 Volkswagen Golf R",
      "2019 Alfa Romeo Giulia Quadrifoglio",
      "Following",
    ]);
  });

  it("marks only the chosen one", () => {
    const current = links(draw([golf, giulia], "car:giulia-2019")).filter((b) => b.current);
    expect(current.map((b) => b.text)).toEqual(["2019 Alfa Romeo Giulia Quadrifoglio"]);
  });

  it("every choice is a link to the caller's address for it, so it works before the page's script does", () => {
    const addresses = [...draw([golf]).matchAll(/<a[^>]*href="([^"]+)"/g)].map(([, href]) => href);
    expect(addresses).toEqual(["/home?whose=all", "/home?whose=car:golf-r-2019", "/home?whose=following"]);
  });

  it("with no cars has All parts and Following only", () => {
    expect(links(draw([], "following"))).toEqual([
      { current: false, text: "All parts", short: null, label: null },
      { current: true, text: "Following", short: null, label: null },
    ]);
  });

  it("gives a car with no photo the grey block with the garage mark, and a photo no name of its own", () => {
    const html = draw([golf, giulia]);
    expect(html.match(/data-testid="no-photo"/g)).toHaveLength(1);
    expect(html).toContain('alt=""');
  });

  it("is a labelled group on a Ruler", () => {
    const html = draw([golf]);
    expect(html).toContain('role="group" aria-label="Whose parts to show"');
    expect(html).toContain("ruler__needle");
  });

  it("never cuts the chosen car's long name; the others keep to two lines (round 9, 21)", () => {
    const estate: VehicleSummary = { id: "c3", slug: "e55", year: 2004, make: "Mercedes-Benz", model: "E 55 AMG Estate 4MATIC Designo Edition", cover_image_url: null };
    const chosen = draw([estate], "car:e55");
    expect(links(chosen).map((b) => b.text)).toContain("2004 Mercedes-Benz E 55 AMG Estate 4MATIC Designo Edition");
    expect(chosen).toMatch(/class="carband__name carband__full">2004 Mercedes/);
    // Not chosen, it keeps two lines, so the band stays its height (round 9 review).
    expect(draw([estate], "all")).toMatch(/class="carband__name carband__full clamp2">2004 Mercedes/);
  });

  it("gives each car a short name for the phone's line: its model, with its year when two share one", () => {
    const cars = links(draw([golf, giulia])).slice(1, 3);
    expect(cars.map((b) => b.short)).toEqual(["Golf R", "Giulia Quadrifoglio"]);
    // The link is still named in full, whichever of the two names is showing.
    expect(cars.map((b) => b.label)).toEqual(["2019 Volkswagen Golf R", "2019 Alfa Romeo Giulia Quadrifoglio"]);
    const older: VehicleSummary = { id: "c4", slug: "golf-r-2016", year: 2016, make: "Volkswagen", model: "golf r", cover_image_url: null };
    expect(links(draw([golf, older])).slice(1, 3).map((b) => b.short)).toEqual(["2019 Golf R", "2016 golf r"]);
  });

  it("a car with no model has one name, its full one", () => {
    const unknown: VehicleSummary = { id: "c5", slug: "mystery", year: 1990, make: "Nissan", model: null, cover_image_url: null };
    const [, car] = links(draw([unknown]));
    expect(car).toEqual({ current: false, text: "1990 Nissan", short: null, label: null });
  });
});
