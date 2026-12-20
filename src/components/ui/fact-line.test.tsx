import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FactLine } from "./fact-line";

describe("FactLine: facts as a line of text (Tuner 6.2)", () => {
  it("draws each figure in black beside its words", () => {
    const html = renderToStaticMarkup(
      <FactLine facts={[{ n: 6, label: "mods on it" }, { n: 1200, label: "photos" }]} />,
    );
    expect(html).toContain('<p class="factline">');
    expect(html).toContain("<b>6</b> mods on it");
    expect(html).toContain("<b>1,200</b> photos");
  });

  it("leaves a zero out rather than saying 0", () => {
    const html = renderToStaticMarkup(
      <FactLine facts={[{ n: 3, label: "mods on it" }, { n: 0, label: "sold" }, { n: null, label: "followers" }]} />,
    );
    expect(html).toContain("mods on it");
    expect(html).not.toContain("sold");
    expect(html).not.toContain("followers");
  });

  it("draws nothing when every fact is zero", () => {
    expect(renderToStaticMarkup(<FactLine facts={[{ n: 0, label: "sold" }, { n: "0", label: "cars" }]} />)).toBe("");
  });
});
