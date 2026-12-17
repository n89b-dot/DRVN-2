import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ICON_COLOURS, iconSvg } from "../../scripts/brand-icons.mjs";

import manifest from "@/app/manifest";

const root = process.cwd();
const tokens = readFileSync(join(root, "src/app/styles/00-tokens-base.css"), "utf8");
const token = (block: string, name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(block)?.[1];
// The light values come first in the file; the dark theme's block redefines them.
const [light, dark] = tokens.split('[data-theme="dark"] {');

/** DRVN's own icons, drawn from the wordmark's D and its red dot (round 9, 33). */
describe("the browser and home screen icons", () => {
  it("the tab's icon is the one the script draws, light and dark", () => {
    const svg = readFileSync(join(root, "src/app/icon.svg"), "utf8");
    expect(svg).toBe(iconSvg());
    expect(svg).toContain("prefers-color-scheme:dark");
  });

  it("are drawn in DESIGN.md's colours", () => {
    for (const [theme, block] of [["light", light], ["dark", dark]] as const) {
      const c = ICON_COLOURS[theme];
      expect([c.canvas, c.ink, c.signal]).toEqual([token(block, "--canvas"), token(block, "--ink"), token(block, "--signal")]);
    }
  });

  it("the favicon is DRVN's: an .ico of 16, 32 and 48px pictures", () => {
    const ico = readFileSync(join(root, "src/app/favicon.ico"));
    expect([ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([1, 3]);
    expect([0, 1, 2].map((i) => ico.readUInt8(6 + i * 16))).toEqual([16, 32, 48]);
    // Each picture is a PNG the script drew, not the starter's bitmap.
    for (const i of [0, 1, 2]) {
      const at = ico.readUInt32LE(6 + i * 16 + 12);
      expect(ico.subarray(at, at + 4).toString("latin1")).toBe("\x89PNG");
    }
  });

  it("a phone's home screen has its icon and every file the manifest names", () => {
    expect(existsSync(join(root, "src/app/apple-icon.png"))).toBe(true);
    const icons = manifest().icons ?? [];
    expect(icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of icons) expect(existsSync(join(root, "public", icon.src))).toBe(true);
  });
});
