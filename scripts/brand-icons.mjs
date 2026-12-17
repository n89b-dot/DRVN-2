// Draws DRVN's icons from the wordmark: its D (Inter Tight 600, the
// wordmark's face and weight) and its red dot on the baseline, on the page's
// own grey, black in the dark theme.
//
//   node scripts/brand-icons.mjs           write every icon
//   node scripts/brand-icons.mjs --check   exit 1 if src/app/icon.svg is stale
//
// It writes:
//   src/app/icon.svg         the browser tab's icon, light and dark
//   src/app/favicon.ico      16, 32 and 48px, light: for what can't read SVG
//   src/app/apple-icon.png   180px, a phone's home screen
//   public/icons/icon-192.png, icon-512.png, maskable-512.png   the manifest's
//
// The colours are DESIGN.md's tokens, written out: an icon is drawn without
// the stylesheet. tests/ci/brand-icons.test.ts checks them against
// 00-tokens-base.css.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The D's outline in font units (2048 to the em), the baseline at y = 0. */
const D_PATH =
  "M614 0L108 0L108 -1490L623 -1490Q845 -1490 1004.5 -1401Q1164 -1312 1250 -1145Q1336 -978 1336 -746Q1336 -514 1250 -346.5Q1164 -179 1002.5 -89.5Q841 0 614 0ZM378 -234L600 -234Q755 -234 859.5 -290.5Q964 -347 1016.5 -461Q1069 -575 1069 -746Q1069 -917 1017 -1030Q965 -1143 862 -1199.5Q759 -1256 607 -1256L378 -1256L378 -234Z";
const D_LEFT = 108;
const D_RIGHT = 1336;
const CAP = 1490;
/** The dot, in font units: a quarter of the D's height across, a little way after it, on the baseline. */
const DOT = 360;
const DOT_GAP = 90;

export const ICON_COLOURS = {
  light: { canvas: "#ececea", ink: "#0b0b0b", signal: "#ee3124" },
  dark: { canvas: "#0a0a0a", ink: "#f3f3f1", signal: "#ff4a3d" },
};

const SIZE = 512;
/** The D stands this tall in the tile: big enough to read at 16px. */
const HEIGHT = 288;

function mark() {
  const scale = HEIGHT / CAP;
  const width = (DOT_GAP + DOT + D_RIGHT - D_LEFT) * scale;
  const x = (SIZE - width) / 2 - D_LEFT * scale;
  const baseline = (SIZE + HEIGHT) / 2;
  const r = (DOT / 2) * scale;
  const cx = x + (D_RIGHT + DOT_GAP + DOT / 2) * scale;
  const round = (n) => Math.round(n * 100) / 100;
  return {
    d: `<path class="ink" transform="translate(${round(x)} ${round(baseline)}) scale(${round(scale * 10000) / 10000})" d="${D_PATH}"/>`,
    dot: `<circle class="dot" cx="${round(cx)}" cy="${round(baseline - r)}" r="${round(r)}"/>`,
  };
}

/** The icon as SVG. `rounded`: a tile with rounded corners (a tab); square for a home screen, which rounds it itself. `dark`: follows the device's theme. */
export function iconSvg({ rounded = true, dark = true } = {}) {
  const { light, dark: night } = ICON_COLOURS;
  const { d, dot } = mark();
  const style = [
    `.tile{fill:${light.canvas}}.ink{fill:${light.ink}}.dot{fill:${light.signal}}`,
    dark ? `@media (prefers-color-scheme:dark){.tile{fill:${night.canvas}}.ink{fill:${night.ink}}.dot{fill:${night.signal}}}` : "",
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">`,
    `<style>${style}</style>`,
    `<rect class="tile" width="${SIZE}" height="${SIZE}"${rounded ? ` rx="${SIZE * 0.22}"` : ""}/>`,
    d,
    dot,
    `</svg>`,
    "",
  ].join("");
}

/** An .ico holding PNGs, each its own size. */
function ico(pngs) {
  const head = Buffer.alloc(6 + pngs.length * 16);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, at);
    head.writeUInt8(size >= 256 ? 0 : size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

async function png(svg, size) {
  const { default: sharp } = await import("sharp");
  return sharp(Buffer.from(svg), { density: 72 * (size / SIZE) * 4 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const svg = iconSvg();
  if (process.argv.includes("--check")) {
    if (readFileSync("src/app/icon.svg", "utf8") !== svg) {
      console.error("src/app/icon.svg is stale: run `node scripts/brand-icons.mjs`.");
      process.exit(1);
    }
    process.exit(0);
  }
  writeFileSync("src/app/icon.svg", svg);
  const tab = iconSvg({ dark: false });
  const square = iconSvg({ rounded: false, dark: false });
  writeFileSync("src/app/favicon.ico", ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(tab, size) })))));
  writeFileSync("src/app/apple-icon.png", await png(square, 180));
  writeFileSync("public/icons/icon-192.png", await png(tab, 192));
  writeFileSync("public/icons/icon-512.png", await png(tab, 512));
  writeFileSync("public/icons/maskable-512.png", await png(square, 512));
  console.log("Wrote the icons.");
}
