/**
 * One brand, however it was typed (Neil's rulings of 26 December 2026:
 * suggest while typing, match loosely, no curated list).
 *
 * A seller types the brand freely, so the same maker arrives as "Öhlins",
 * "ohlins" and " ÖHLINS ". `foldBrand` is the one place that decides two
 * spellings are the same brand: capitals, accents and stray spaces are
 * ignored, nothing else. "Ohlins Racing" is another brand.
 */
export function foldBrand(brand: string): string {
  return brand
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * The spelling to save for a typed brand: the one already on DRVN when the
 * typed brand folds to it, otherwise the brand as typed (trimmed). `known`
 * is the brands with parts for sale, the most used first, so where two
 * spellings of one brand are already there the more used one is chosen.
 */
export function snapBrand(typed: string, known: readonly string[]): string {
  const brand = typed.trim();
  if (!brand) return "";
  const folded = foldBrand(brand);
  return known.find((spelling) => foldBrand(spelling) === folded) ?? brand;
}

export type BrandCount = { brand: string; total: number };

/**
 * The spellings a typed brand may be saved in: every brand with parts for
 * sale, the most used first. `own` is the brand a live listing carries now,
 * when that listing is the one being edited: if it is the only part under
 * that spelling, the spelling is left out, so a seller who corrects their
 * own "bbs" to "BBS" is not sent back to "bbs".
 */
export function knownSpellings(brands: readonly BrandCount[], own?: string | null): string[] {
  return brands.filter((row) => !(own && row.brand === own && row.total <= 1)).map((row) => row.brand);
}

/**
 * The brand to ask the Marketplace for. The search functions match one
 * brand, whatever its capitals (`brand_key = lower(p_brand)`), so a typed
 * brand that already matches a stored spelling that way is sent as it is,
 * and finds exactly what it found before. Otherwise it is sent in the stored
 * spelling it folds to: "ohlins" finds the parts listed as "Öhlins".
 */
export function brandForFilter(typed: string, known: readonly string[]): string {
  const brand = typed.trim();
  if (!brand) return "";
  const lower = brand.toLowerCase();
  if (known.some((spelling) => spelling.toLowerCase() === lower)) return brand;
  return snapBrand(brand, known);
}
