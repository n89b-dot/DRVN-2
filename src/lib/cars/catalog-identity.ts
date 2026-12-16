/**
 * Which catalogue vehicle a car is, after its owner saves its make and model.
 *
 * The catalogue's ids are what every fit on DRVN is worked out from (Home,
 * the Garage's count, the Marketplace's "fits your car"), so a car must never
 * keep the ids of a vehicle its words no longer name: a 2018 BMW 330i whose
 * owner retypes it as a Toyota Supra would otherwise be told 330i parts fit
 * it. We never claim more fit than is true.
 *
 *   - make and model unchanged: the ids stay (a car with no model id is
 *     matched again, so fixing the catalogue fixes the car);
 *   - changed, and the new words name a catalogue make and model: the new ids;
 *   - changed, no match, the same make, and the new model is the catalogue
 *     model's name or that name and more words ("M3" to "M3 Competition",
 *     never "M340i"): the ids stay;
 *   - anything else: both ids are cleared, and the Garage says the car isn't
 *     in the catalogue, with the way to fix it.
 *
 * Words are compared without case or extra spaces, after any VIN fill.
 *
 * The result is the columns to write ({} keeps them). Writing
 * catalog_model_id fires car_generation_before_write, which keeps a
 * generation only when it belongs to the car's model now, so a changed or
 * cleared model never keeps the old model's generation.
 */
export type CatalogIds = { catalog_make_id: number | null; catalog_model_id: number | null };

export const catalogWords = (value: string | null | undefined) => (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export async function nextCatalogIds(
  before: { make: string | null; model: string | null; makeId: number | null; modelId: number | null },
  after: { make: string; model: string | null },
  catalogue: {
    /** The catalogue's ids for these words, each null when not found. */
    match: (make: string, model: string | null) => Promise<{ makeId: number | null; modelId: number | null }>;
    /** The catalogue model's own name, for the "M3 Competition" case. */
    modelName: (modelId: number) => Promise<string | null>;
  },
): Promise<Partial<CatalogIds>> {
  const sameMake = catalogWords(before.make) === catalogWords(after.make);
  const unchanged = sameMake && catalogWords(before.model) === catalogWords(after.model);
  if (unchanged && before.modelId) return {};
  const tidy = (value: string | null) => (value ? value.trim().replace(/\s+/g, " ") : value);
  const found = await catalogue.match(tidy(after.make)!, tidy(after.model));
  if (found.makeId && found.modelId) {
    return found.makeId === before.makeId && found.modelId === before.modelId ? {} : { catalog_make_id: found.makeId, catalog_model_id: found.modelId };
  }
  if (unchanged) return {};
  if (before.modelId && sameMake) {
    const name = catalogWords(await catalogue.modelName(before.modelId));
    // Whole words only: "M3 Competition" is still an M3, "M340i" is not.
    const words = catalogWords(after.model);
    if (name && (words === name || words.startsWith(`${name} `))) return {};
  }
  // A car with only a make id keeps it while the make is the same.
  if (!before.modelId && sameMake) return {};
  if (!before.makeId && !before.modelId) return {};
  return { catalog_make_id: null, catalog_model_id: null };
}
