import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageHead } from "./page-head";

describe("PageHead figure (7.3a)", () => {
  it("draws the figure, its unit and its label beside the head", () => {
    const html = renderToStaticMarkup(<PageHead title="Disputes" figure={{ value: 6, unit: "days", label: "the oldest has waited" }} />);
    expect(html).toContain("pagehead--figure");
    expect(html).toContain("the oldest has waited");
    expect(html).toMatch(/>6</);
    expect(html).toContain(">days<");
  });

  it("draws no figure when there is no whole number to say", () => {
    for (const value of [null, undefined, 2.5]) {
      const html = renderToStaticMarkup(<PageHead title="Disputes" figure={{ value, unit: "days", label: "the oldest has waited" }} />);
      expect(html).not.toContain("pagehead--figure");
      expect(html).not.toContain("the oldest has waited");
    }
  });
});
