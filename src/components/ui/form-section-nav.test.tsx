import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FormSectionNav, sectionInView } from "./form-section-nav";

const SECTIONS = [
  { id: "s-photos", label: "Photos", done: true },
  { id: "s-part", label: "The part", done: false },
  { id: "s-price", label: "Price", done: false },
];

describe("FormSectionNav (Tuner 6.3c)", () => {
  it("names the section whose top last crossed the reading line", () => {
    expect(sectionInView([], 400, false)).toBe(-1);
    expect(sectionInView([120, 900, 1600], 400, false)).toBe(0);
    expect(sectionInView([-800, 300, 1100], 400, false)).toBe(1);
    expect(sectionInView([-1600, -700, 80], 400, false)).toBe(2);
    // Every top still below the line: the first section is the one on screen.
    expect(sectionInView([500, 900], 400, false)).toBe(0);
  });

  it("names the last section at the page's end, even when its top never reaches the line", () => {
    expect(sectionInView([-1600, -700, 600], 400, true)).toBe(2);
  });

  it("draws each section as a jump link, the first one current, and says which are done", () => {
    const html = renderToStaticMarkup(<FormSectionNav sections={SECTIONS} />);
    expect(html).toContain('<nav aria-label="Sections" class="secnav">');
    expect(html).toMatch(/<a href="#s-photos" class="secnav__link" data-done="" aria-current="location">Photos<span class="sr-only">, done<\/span><\/a>/);
    expect(html).toMatch(/<a href="#s-part" class="secnav__link">The part<\/a>/);
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(html.match(/, done/g)).toHaveLength(1);
  });

  it("draws nothing with no sections", () => {
    expect(renderToStaticMarkup(<FormSectionNav sections={[]} />)).toBe("");
  });
});
