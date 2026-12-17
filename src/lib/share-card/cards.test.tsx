// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ImageResponse } from "next/og";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ogFonts, shareImageOptions } from "@/lib/fonts/og";

import { CarShare, DrvnShare, PartShare, ProfileShare, SHARE_SIZE } from "./cards";

const CARDS = {
  part: <PartShare title="Akrapovič Slip-On Line titanium exhaust" label="For sale" price="$2,150" seller="Marisol Apex" photo={null} />,
  sold: <PartShare title="Set of four BBS centre caps" label="Sold" price="" seller="Rui Matsuda" photo={null} />,
  car: <CarShare title="2019 Alfa Romeo Giulia Quadrifoglio" photo={null} />,
  profile: <ProfileShare name="Marisol Apex" handle="@apexmarisol" initials="MA" avatar={null} cars={["2024 Lotus Emira", "2004 Honda S2000"]} />,
  drvn: <DrvnShare />,
};

describe("the share images (Tuner 7.3e)", () => {
  it("each draws to a 1200 × 630 picture", async () => {
    for (const [name, card] of Object.entries(CARDS)) {
      const bytes = new Uint8Array(await new ImageResponse(card, await shareImageOptions(SHARE_SIZE)).arrayBuffer());
      // A PNG, as wide and as tall as the size it says.
      expect([...bytes.slice(1, 4)].map((b) => String.fromCharCode(b)).join(""), name).toBe("PNG");
      const view = new DataView(bytes.buffer);
      expect([view.getUint32(16), view.getUint32(20)], name).toEqual([1200, 630]);
    }
  }, 60_000);

  it("say no web address, nothing in capitals but the wordmark, and nothing heavier than 600", () => {
    for (const [name, card] of Object.entries(CARDS)) {
      const html = renderToStaticMarkup(card);
      expect(html, name).not.toMatch(/drvn\.app|https?:\/\//);
      expect(html, name).not.toMatch(/text-transform:\s*uppercase/);
      for (const [, weight] of html.matchAll(/font-weight:\s*(\d+)/g)) expect(Number(weight), name).toBeLessThanOrEqual(600);
    }
  });

  it("a sold part shows no price", () => {
    expect(renderToStaticMarkup(CARDS.sold)).not.toContain("$");
  });

  it("a part or a car with no photo shows the app's own no-photo mark", () => {
    const icons = readFileSync(join(process.cwd(), "src/components/ui/icons.tsx"), "utf8");
    for (const card of [CARDS.part, CARDS.car]) {
      const paths = [...renderToStaticMarkup(card).matchAll(/<path d="([^"]+)"/g)].map(([, d]) => d);
      expect(paths.length).toBeGreaterThan(0);
      for (const d of paths) expect(icons, d).toContain(d);
    }
  });

  it("draws in Inter Tight, 400, 500 and 600, Latin and Latin Extended", async () => {
    const fonts = await ogFonts();
    expect(fonts).toHaveLength(6);
    for (const font of fonts) expect(font).toMatchObject({ name: "Inter Tight", style: "normal" });
    expect([...new Set(fonts.map((font) => font.weight))].sort()).toEqual([400, 500, 600]);
    expect(await shareImageOptions(SHARE_SIZE)).toMatchObject({ fonts });
  });
});
