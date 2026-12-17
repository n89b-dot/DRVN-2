import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SkeletonPage, SkeletonTable, type SkeletonShape } from "./skeleton";

const SHAPES: SkeletonShape[] = ["rows", "order", "cards", "profile", "form"];

describe("loading pages in their own shape (Tuner 7.3f)", () => {
  it("each shape reads its label out once and shows no words", () => {
    for (const shape of SHAPES) {
      const html = renderToStaticMarkup(<SkeletonPage label="Loading your order" shape={shape} />);
      expect(html.match(/role="status"/g), shape).toHaveLength(1);
      expect(html, shape).toContain("Loading your order…");
      // The status line is the only text: the rest is grey bars, hidden from a screen reader.
      const seen = html.replace(/<p role="status"[^>]*>.*?<\/p>/, "").replace(/<[^>]+>/g, "");
      expect(seen, shape).toBe("");
      expect(html, shape).toContain('aria-hidden="true"');
    }
  });

  it("each shape is drawn differently", () => {
    const drawn = new Set(SHAPES.map((shape) => renderToStaticMarkup(<SkeletonPage shape={shape} />)));
    expect(drawn.size).toBe(SHAPES.length);
  });

  it("an order has its blocks; a profile its round photo; cards and a profile their 4:3 photos", () => {
    expect(renderToStaticMarkup(<SkeletonPage shape="order" />).match(/class="tile/g)?.length).toBeGreaterThanOrEqual(5);
    expect(renderToStaticMarkup(<SkeletonPage shape="profile" />)).toContain("!rounded-full");
    for (const shape of ["cards", "profile"] as const) expect(renderToStaticMarkup(<SkeletonPage shape={shape} />)).toContain("aspect-[4/3]");
  });

  it("the console's table names itself and draws its rows", () => {
    const html = renderToStaticMarkup(<SkeletonTable label="Loading the console" rows={3} />);
    expect(html).toContain("Loading the console…");
    expect(html.match(/class="ghostrow"/g)).toHaveLength(3);
  });
});
