import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SheetActions } from "./sheet-actions";

const links = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[2], m[1].replace(/&amp;/g, "&")]);

/** PRD 2026-12 G-6: each car offers "Parts for this car". */
describe("the Garage sheet's tool rail", () => {
  it("offers Manage, List a part and Parts for this car, opening the Marketplace on the car", () => {
    const html = renderToStaticMarkup(<SheetActions carId="car-1" partsHref="/marketplace?vehicle=12-340&vyear=2003" />);
    expect(links(html)).toEqual([
      ["Manage", "/garage/car-1/edit"],
      ["List a part", "/sell?car=car-1"],
      ["Parts for this car", "/marketplace?vehicle=12-340&vyear=2003"],
    ]);
  });

  it("keeps the two tools when it is handed nowhere to send the third", () => {
    expect(links(renderToStaticMarkup(<SheetActions carId="car-1" />)).map(([label]) => label)).toEqual(["Manage", "List a part"]);
  });
});
