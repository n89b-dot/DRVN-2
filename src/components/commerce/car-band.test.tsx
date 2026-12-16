import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { VehicleSummary } from "@/components/ui/vehicle-card";

import { CarBand, type CarBandChoice } from "./car-band";

const golf: VehicleSummary = { id: "c1", slug: "golf-r-2019", year: 2019, make: "Volkswagen", model: "Golf R", cover_image_url: "https://example.test/golf.jpg" };
const giulia: VehicleSummary = { id: "c2", slug: "giulia-2019", year: 2019, make: "Alfa Romeo", model: "Giulia Quadrifoglio", cover_image_url: null };

const draw = (cars: VehicleSummary[], chosen: CarBandChoice = "all") =>
  renderToStaticMarkup(<CarBand cars={cars} chosen={chosen} onChoose={() => {}} />);
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)].map(([, pressed, inner]) => ({
    pressed: pressed === "true",
    text: inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  }));

describe("CarBand", () => {
  it("lists All parts, each car by its full name, then Following", () => {
    expect(buttons(draw([golf, giulia])).map((b) => b.text)).toEqual([
      "All parts",
      "2019 Volkswagen Golf R",
      "2019 Alfa Romeo Giulia Quadrifoglio",
      "Following",
    ]);
  });

  it("presses only the chosen one", () => {
    const pressed = buttons(draw([golf, giulia], "car:giulia-2019")).filter((b) => b.pressed);
    expect(pressed.map((b) => b.text)).toEqual(["2019 Alfa Romeo Giulia Quadrifoglio"]);
  });

  it("with no cars has All parts and Following only", () => {
    expect(buttons(draw([], "following"))).toEqual([
      { pressed: false, text: "All parts" },
      { pressed: true, text: "Following" },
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
});
