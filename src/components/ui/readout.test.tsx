import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { formatPrice } from "@/lib/marketplace/taxonomy";

import { Readout, readoutText } from "./readout";

/** What a reader is told, and what the digits and marks spell, from the drawn markup. */
function drawn(html: string) {
  const said = /<span class="sr-only"[^>]*>([^<]*)<\/span>/.exec(html)?.[1] ?? null;
  const fig = /<span class="readout__fig"[^>]*>([\s\S]*)<\/span><\/span>$/.exec(html)?.[1] ?? "";
  // Each digit column shows the figure its --d names; marks and separators are their text.
  const spelt = [...fig.matchAll(/class="readout__(mark|sep)">([^<]*)<|--d:(\d)/g)]
    .map((m) => (m[3] !== undefined ? m[3] : m[2]))
    .join("");
  return { said: said?.replace(/&quot;/g, '"').replace(/&amp;/g, "&"), spelt };
}

const PRICES = [0, 1, 5, 99, 100, 101, 1250, 12999, 13000, 129990, 100000, 123456789, 999999999999, -1, -500, -12999];

describe("Readout never changes a price (Tuner 3.4)", () => {
  it("says every price exactly as formatPrice does", () => {
    for (const cents of PRICES) expect(readoutText({ cents })?.text, String(cents)).toBe(formatPrice(cents));
  });

  it("draws what it says: $129.99 is never $130", () => {
    for (const cents of PRICES) {
      const { said, spelt } = drawn(renderToStaticMarkup(<Readout cents={cents} />));
      expect(said, String(cents)).toBe(formatPrice(cents));
      expect(spelt, String(cents)).toBe(formatPrice(cents));
    }
    expect(drawn(renderToStaticMarkup(<Readout cents={12999} />)).said).toBe("$129.99");
  });

  it("draws nothing for a figure it cannot draw exactly", () => {
    for (const cents of [12999.5, Number.NaN, Infinity, 2 ** 60, null, undefined]) {
      expect(renderToStaticMarkup(<Readout cents={cents} />), String(cents)).toBe("");
    }
    for (const value of [2.5, Number.NaN, -Infinity, null]) {
      expect(renderToStaticMarkup(<Readout value={value} />), String(value)).toBe("");
    }
  });

  it("draws a whole figure with its padding, and a negative one with its minus", () => {
    const two = drawn(renderToStaticMarkup(<Readout value={2} digits={2} />));
    expect(two).toEqual({ said: "2", spelt: "02" });
    expect(drawn(renderToStaticMarkup(<Readout value={-3} />))).toEqual({ said: "-3", spelt: "-3" });
    expect(drawn(renderToStaticMarkup(<Readout value={1284500} prefix="$" />))).toEqual({ said: "$1,284,500", spelt: "$1,284,500" });
  });

  it("draws a mark after the figure in the second tone: a percentage (the fees page)", () => {
    const html = renderToStaticMarkup(<Readout value={10} suffix="%" />);
    expect(drawn(html)).toEqual({ said: "10%", spelt: "10%" });
    expect(html).toMatch(/<span class="readout__mark">%<\/span><\/span><\/span>$/);
    expect(readoutText({ value: 10, suffix: "%" })).toEqual({ text: "10%", lead: 0 });
  });

  it("keeps a digit's column by its place, so cents come in beside the dollars", () => {
    const keys = (cents: number) =>
      [...renderToStaticMarkup(<Readout cents={cents} />).matchAll(/--d:(\d);--i:(\d+)/g)].map((m) => m[2]);
    // Cents roll first: the right-most digit has order 0.
    expect(keys(12999)).toEqual(["4", "3", "2", "1", "0"]);
    expect(keys(13000)).toEqual(["2", "1", "0"]);
  });

  it("takes Statement's sizes", () => {
    expect(renderToStaticMarkup(<Readout cents={100} size="m" />)).toContain('class="readout readout--m"');
    expect(renderToStaticMarkup(<Readout cents={100} />)).toContain('class="readout readout--xl"');
  });

  it("draws the fitted display sizes in a box they fit to, a long amount at the smaller size (round 9, 17)", () => {
    const offer = renderToStaticMarkup(<Readout cents={130000} size="3xl" className="mt-2" />);
    expect(offer).toMatch(/^<span class="readout-box mt-2"><span class="readout readout--3xl">/);
    const long = renderToStaticMarkup(<Readout cents={1234567} size="3xl" />);
    expect(long).toContain('class="readout readout--3xl is-long"');
    expect(renderToStaticMarkup(<Readout cents={145000} size="2xl" />)).toContain('class="readout readout--2xl"');
  });
});
