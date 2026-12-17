import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Inter Tight for the share images (Tuner 7.3e), in the one place they are
 * loaded. next/og reads TTF, OTF and WOFF, not the WOFF2 the app ships, so
 * the share images need their own files: one per weight (400, 500, 600),
 * normal, for Latin and Latin Extended (the "č" in "Akrapovič"), kept in this
 * folder under the names below (SIL Open Font License, as the app's own).
 *
 * The files are @fontsource/inter-tight 5.3.1's WOFF files, copied here (the
 * package is not a dependency), with its LICENSE. A file that is missing is
 * left out, and with none next/og draws in its own font;
 * tests/ci/share-images.test.ts fails if any is missing.
 *
 * The two names the files are registered under. Latin Extended has its own:
 * under one name with Latin, next/og drew a letter only it has (the "č") from
 * its first file, 400, whatever the weight around it. A family list with
 * both, Latin first, takes the letter from the right weight.
 */
export const OG_FONT = "Inter Tight";
export const OG_FONT_EXT = "Inter Tight Ext";
/** The font-family every share image is drawn in. */
export const OG_FONT_FAMILY = `"${OG_FONT}", "${OG_FONT_EXT}", sans-serif`;

export const OG_FONT_FILES = [400, 500, 600].flatMap((weight) =>
  (["latin", "latin-ext"] as const).map((subset) => ({
    weight: weight as 400 | 500 | 600,
    file: `inter-tight-${subset}-${weight}-normal.woff`,
    name: subset === "latin" ? OG_FONT : OG_FONT_EXT,
  })),
);

export type OgFont = { name: string; data: ArrayBuffer; weight: 400 | 500 | 600; style: "normal" };

let loaded: Promise<OgFont[]> | null = null;

/** Every Inter Tight file that is here, read once per server. */
export function ogFonts(): Promise<OgFont[]> {
  loaded ??= Promise.all(
    OG_FONT_FILES.map(async ({ weight, file, name }) => {
      try {
        const bytes = await readFile(join(process.cwd(), "src/lib/fonts/og", file));
        return { name, data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, weight, style: "normal" as const };
      } catch {
        return null;
      }
    }),
  ).then((fonts) => fonts.filter((font): font is OgFont => font !== null));
  return loaded;
}

/**
 * A share image's options: its size, and Inter Tight when its files are
 * here. With none, the fonts are left out so next/og uses its own (it
 * refuses an empty list).
 */
export async function shareImageOptions(size: { width: number; height: number }) {
  const fonts = await ogFonts();
  return fonts.length ? { ...size, fonts } : { ...size };
}
