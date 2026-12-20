// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

import { ImageResponse } from "next/og";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OG_FONT_FAMILY, ogFonts, shareImageOptions } from "@/lib/fonts/og";

import { CarShare, carNameSize, DrvnShare, PartShare, ProfileShare, SHARE_SIZE } from "./cards";

const LONG_CAR = "2004 Mercedes-Benz E 55 AMG Estate 4MATIC with the Designo Edition package";

const CARDS = {
  part: <PartShare title="Akrapovič Slip-On Line titanium exhaust" label="For sale" price="$2,150" seller="Marisol Apex" photo={null} />,
  sold: <PartShare title="Set of four BBS centre caps" label="Sold" price="" seller="Rui Matsuda" photo={null} />,
  car: <CarShare title="2019 Alfa Romeo Giulia Quadrifoglio" photo={null} />,
  profile: <ProfileShare name="Marisol Apex" handle="@apexmarisol" initials="MA" avatar={null} cars={["2024 Lotus Emira", "2004 Honda S2000"]} />,
  // A car longer than a line: it wraps over the two lines, never cut mid-word.
  profileLong: <ProfileShare name="Marisol Apex" handle="@apexmarisol" initials="MA" avatar={null} cars={[LONG_CAR, "2004 Honda S2000"]} />,
  drvn: <DrvnShare />,
};

/** How many dark pixels a PNG from next/og has (8-bit RGBA, as it draws). */
function ink(png: Uint8Array): number {
  const view = Buffer.from(png);
  const width = view.readUInt32BE(16);
  const height = view.readUInt32BE(20);
  const parts: Buffer[] = [];
  for (let at = 8; at < view.length; ) {
    const length = view.readUInt32BE(at);
    const type = view.toString("ascii", at + 4, at + 8);
    if (type === "IDAT") parts.push(view.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const rows: Uint8Array[] = [];
  let dark = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const above = rows[y - 1] ?? new Uint8Array(stride);
    const row = new Uint8Array(stride);
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? row[x - 4] : 0;
      const up = above[x];
      const corner = x >= 4 ? above[x - 4] : 0;
      const guess = left + up - corner;
      const nearest =
        Math.abs(guess - left) <= Math.abs(guess - up) && Math.abs(guess - left) <= Math.abs(guess - corner)
          ? left
          : Math.abs(guess - up) <= Math.abs(guess - corner)
            ? up
            : corner;
      const add = [0, left, up, (left + up) >> 1, nearest][filter];
      row[x] = (line[x] + add) & 0xff;
    }
    rows.push(row);
    for (let x = 0; x < stride; x += 4) if (row[x + 3] > 128 && row[x] < 128) dark++;
  }
  return dark;
}

describe("the share images (Tuner 7.3e)", () => {
  it("draws a letter only Latin Extended has at the weight around it (the č in Akrapovič)", async () => {
    const drawn = async (letter: string, weight: 400 | 600) =>
      ink(
        new Uint8Array(
          await new ImageResponse(
            (
              <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#fff", color: "#000", fontFamily: OG_FONT_FAMILY, fontSize: 200, fontWeight: weight }}>
                {letter}
              </div>
            ),
            await shareImageOptions({ width: 300, height: 300 }),
          ).arrayBuffer(),
        ),
      );
    // Under one name with Latin, the č was drawn from the 400 file at every
    // weight: the same ink at 400 and 600, beside a heavier c.
    const c = { 400: await drawn("c", 400), 600: await drawn("c", 600) };
    const caron = { 400: await drawn("č", 400), 600: await drawn("č", 600) };
    expect(c[600] / c[400], "the Latin c gets heavier").toBeGreaterThan(1.15);
    expect(caron[600] / caron[400], "the č gets heavier as the c does").toBeGreaterThan(1.15);
  });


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
    for (const font of fonts) expect(font.style).toBe("normal");
    // Latin under one name and Latin Extended under its own, each at all three weights.
    for (const name of ["Inter Tight", "Inter Tight Ext"]) {
      expect(fonts.filter((font) => font.name === name).map((font) => font.weight).sort(), name).toEqual([400, 500, 600]);
    }
    expect(OG_FONT_FAMILY).toBe('"Inter Tight", "Inter Tight Ext", sans-serif');
    expect(await shareImageOptions(SHARE_SIZE)).toMatchObject({ fonts });
  });

  it("lets a long first car wrap over the two lines it has, never on one line cut at the edge", () => {
    const html = renderToStaticMarkup(CARDS.profileLong);
    const first = html.match(/<span style="([^"]*)">2004 Mercedes-Benz[^<]*<\/span>/);
    expect(first?.[1]).toBeDefined();
    expect(first?.[1]).not.toMatch(/white-space:\s*nowrap/);
    expect(first?.[1]).toMatch(/line-clamp:\s*2/);
    // Later cars stay whole, with an ellipsis if one is longer than the line.
    expect(html).toMatch(/white-space:nowrap;overflow:hidden;text-overflow:ellipsis[^"]*">· 2004 Honda S2000/);
  });

  it("sets a car's whole name, smaller when it is long, never cut (round 9, 21)", () => {
    expect(carNameSize("2019 Alfa Romeo Giulia Quadrifoglio")).toBe(52);
    const longest = `${LONG_CAR} and the panoramic roof from the 2006 facelift`;
    expect(carNameSize(LONG_CAR)).toBeLessThan(52);
    expect(carNameSize(longest)).toBeLessThan(carNameSize(LONG_CAR));
    const html = renderToStaticMarkup(<CarShare title={longest} photo={null} />);
    expect(html).toContain(longest);
    expect(html).toContain(`font-size:${carNameSize(longest)}px`);
    expect(html).not.toMatch(/line-clamp:3/);
  });

  it("draws a long car's card at 1200 × 630", async () => {
    const response = new ImageResponse(<CarShare title={`${LONG_CAR} and the panoramic roof from the 2006 facelift`} photo={null} />, await shareImageOptions(SHARE_SIZE));
    expect(ink(new Uint8Array(await response.arrayBuffer()))).toBeGreaterThan(0);
  });
});

