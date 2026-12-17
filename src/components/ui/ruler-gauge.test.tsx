import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Ruler } from "./ruler";

/** The Ruler as a gauge: the needle at a fraction between two ends (round 9, 16). */
describe("a gauge Ruler", () => {
  it("stands the needle at the fraction given, kept between the ends", () => {
    expect(renderToStaticMarkup(<Ruler at={0.25} />)).toMatch(/class="ruler ruler--gauge"[^>]*><div class="ruler__in" data-at="" style="--at:0.25"/);
    expect(renderToStaticMarkup(<Ruler at={3} />)).toContain('style="--at:1"');
    expect(renderToStaticMarkup(<Ruler at={-1} />)).toContain('style="--at:0"');
  });

  it("draws the ticks with no needle when there is nothing to place, and hides itself from a screen reader", () => {
    const html = renderToStaticMarkup(<Ruler at={null} />);
    expect(html).not.toContain("data-at");
    expect(html).toContain('aria-hidden="true"');
  });
});
