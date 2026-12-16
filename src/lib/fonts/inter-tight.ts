import localFont from "next/font/local";

/**
 * DRVN's one typeface, Inter Tight (DESIGN.md, "Type"), served from the
 * app's own files (`./inter-tight/`, SIL Open Font License, `OFL.txt`).
 *
 * The files are the ones next/font/google fetched, held to the weights
 * DESIGN.md uses (400 to 600) and split by unicode range the way Google
 * splits them, with one more: a small European set (Latin Extended-A, which
 * holds the "č" in "Akrapovič", Romanian ș ț and ẞ), taken out of the large
 * extended-Latin file. A page with "Akrapovič" on it fetches about 10 KB for
 * it instead of about 88 KB, and the full extended file stays as the
 * fallback for every other letter, so none is ever missing.
 *
 * Every call names the same family, `interTight` (next/font/local wants the
 * declared family to equal the constant's name, which the Latin call's CSS
 * variable carries), so the browser treats the files as one face and fetches a file only for a page that shows a letter
 * in its range. The ranges do not overlap, so the order the rules land in
 * does not matter. Only the Latin file is preloaded and only it carries the
 * size-matched Arial fallback; the others are fetched when needed.
 *
 * Generated: the ranges were worked out from Google's, with the European set
 * taking its letters from extended Latin and Vietnamese. To rebuild, cut the
 * files again from next/font/google's and keep the ranges disjoint.
 */

/** Cyrillic Extended. */
export const interTightCyrillicExt = localFont({
  src: "./inter-tight/inter-tight-cyrillic-ext.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight-cyrillic-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+460-48F, U+492-4AF, U+4B2-52F, U+1C80-1C8A, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
  ],
});

/** Cyrillic. */
export const interTightCyrillic = localFont({
  src: "./inter-tight/inter-tight-cyrillic.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight-cyrillic",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+400-45F, U+490-491, U+4B0-4B1, U+2116" },
  ],
});

/** Greek Extended. */
export const interTightGreekExt = localFont({
  src: "./inter-tight/inter-tight-greek-ext.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight-greek-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+1F00-1FFF" },
  ],
});

/** Greek. */
export const interTightGreek = localFont({
  src: "./inter-tight/inter-tight-greek.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight-greek",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+370-377, U+37A-37F, U+384-38A, U+38C, U+38E-3A1, U+3A3-3FF" },
  ],
});

/** Vietnamese tones. */
export const interTightVietnamese = localFont({
  src: "./inter-tight/inter-tight-vietnamese.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight-vietnamese",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+300-301, U+303, U+309, U+323, U+1EA0-1EF1" },
  ],
});

/** The rest of Latin Extended, the fallback for any letter the European set lacks. */
export const interTightLatinExt = localFont({
  src: "./inter-tight/inter-tight-latin-ext.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight-latin-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+180-217, U+21C-2BA, U+2BD-2C5, U+2C7-2CC, U+2CE-2D7, U+2DD-2FF, U+1D00-1DBF, U+1E00-1E9D, U+1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});

/** The European letters names and brands need (Latin Extended-A, Romanian ș ț, ẞ). */
export const interTightEuro = localFont({
  src: "./inter-tight/inter-tight-euro.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight-euro",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+100-130, U+132-151, U+154-17F, U+218-21B, U+1E9E" },
  ],
});

/** Latin. */
export const interTight = localFont({
  src: "./inter-tight/inter-tight-latin.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-inter-tight",
  preload: true,
  adjustFontFallback: "Arial",
  declarations: [
    { prop: "font-family", value: "interTight" },
    { prop: "unicode-range", value: "U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

/** Every face's class, for the root element: each one's rules must load. */
export const interTightFaces = [
  interTightCyrillicExt.variable,
  interTightCyrillic.variable,
  interTightGreekExt.variable,
  interTightGreek.variable,
  interTightVietnamese.variable,
  interTightLatinExt.variable,
  interTightEuro.variable,
  interTight.variable,
].join(" ");
