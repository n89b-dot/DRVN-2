import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { VehicleSummary } from "@/components/ui/vehicle-card";

import { CarBand, type CarBandChoice } from "./car-band";

const golf: VehicleSummary = { id: "c1", slug: "golf-r-2019", year: 2019, make: "Volkswagen", model: "Golf R", cover_image_url: "https://example.test/golf.jpg" };
const giulia: VehicleSummary = { id: "c2", slug: "giulia-2019", year: 2019, make: "Alfa Romeo", model: "Giulia Quadrifoglio", cover_image_url: null };

const draw = (cars: VehicleSummary[], chosen: CarBandChoice = "all") =>
  renderToStaticMarkup(<CarBand cars={cars} chosen={chosen} hrefFor={(choice) => `/home?whose=${choice}`} onChoose={() => {}} />);
const styles = readFileSync(join(process.cwd(), "src/app/styles/09-states-content.css"), "utf8");
/** The first rule with this selector. */
const rule = (selector: string) => styles.split(`\n  ${selector} {`)[1]?.split("}")[0] ?? "";
const links = (html: string) =>
  [...html.matchAll(/<a([^>]*)>(.*?)<\/a>/g)].map(([, attributes, inner]) => ({
    current: attributes.includes('aria-current="true"'),
    text: inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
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
      { current: false, text: "All parts" },
      { current: true, text: "Following" },
    ]);
  });

  it("shows a car by its name alone, with or without a photo of it (Neil, 24 Dec 2026)", () => {
    const html = draw([golf, giulia]);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("no-photo");
  });

  it("is a labelled group on a Ruler", () => {
    const html = draw([golf]);
    expect(html).toContain('role="group" aria-label="Whose parts to show"');
    expect(html).toContain("ruler__needle");
    // It can be slid, for the eye and the finger only: the links are the way in for everyone else.
    expect(html).toContain('<span class="ruler__grip" aria-hidden="true">');
  });

  it("never cuts the chosen car's long name; the others keep to two lines (round 9, 21)", () => {
    const estate: VehicleSummary = { id: "c3", slug: "e55", year: 2004, make: "Mercedes-Benz", model: "E 55 AMG Estate 4MATIC Designo Edition", cover_image_url: null };
    const chosen = draw([estate], "car:e55");
    expect(links(chosen).map((b) => b.text)).toContain("2004 Mercedes-Benz E 55 AMG Estate 4MATIC Designo Edition");
    // Not chosen, each of its two lines is cut short, so the band stays its height (round 9 review).
    expect(rule(".carband__make,\n  .carband__model,\n  .carband__word")).toMatch(/white-space: nowrap/);
    expect(rule('.carband__who[aria-current="true"] .carband__make,\n  .carband__who[aria-current="true"] .carband__model')).toMatch(/white-space: normal/);
  });

  it("sets the year and make over the model, and still reads as one name", () => {
    expect(draw([giulia])).toContain('<span class="carband__make">2019 Alfa Romeo </span><span class="carband__model">Giulia Quadrifoglio</span>');
    // All parts and Following are one line, at the section size.
    for (const word of ["All parts", "Following"]) expect(draw([giulia])).toContain(`<span class="carband__name"><span class="carband__word">${word}</span></span>`);
    expect(styles).toMatch(/\}\n  \.carband__word \{\n    font-size: var\(--text-section\);/);
    // With no model there is one line, whatever is known.
    const bare: VehicleSummary = { id: "c4", slug: "bare", year: 1994, make: "Toyota", model: "", cover_image_url: null };
    expect(draw([bare])).toContain('<span class="carband__name"><span class="carband__model">1994 Toyota</span></span>');
  });
});
