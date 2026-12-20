/**
 * Which car a saved car is, from the form that names it (Add a car, sign-up,
 * a car's Manage page): a row of DRVN's list, or the words its owner typed
 * for a car that isn't in it. Never something between: a car that isn't
 * listed has no ids, so no part is matched to it, however close its words
 * are to a listed car's. A fit is never claimed that nobody chose.
 *
 * Every fit on DRVN (Home, the Garage's count, "fits your car") goes by the
 * ids. Writing catalog_model_id fires car_generation_before_write, which
 * drops a generation that isn't the new model's.
 */
export type CarIdentity = {
  make: string;
  model: string | null;
  catalog_make_id: number | null;
  catalog_model_id: number | null;
};

/** The most the picker takes for a make or a model typed by hand. */
const WORDS = 60;
const words = (form: FormData, name: string) => String(form.get(name) ?? "").trim().replace(/\s+/g, " ").slice(0, WORDS);

export async function readCarIdentity(
  form: FormData,
  /** The list's own names for a make and model, or null when there is no such pair. */
  listedCar: (makeId: number, modelId: number) => Promise<{ make: string; model: string } | null>,
  /** The car as it is stored, when one is being changed. */
  before?: { catalog_make_id: number | null; catalog_model_id: number | null },
): Promise<{ identity: CarIdentity | null } | { error: string }> {
  const makeId = Number(form.get("catalog_make_id")) || null;
  const modelId = Number(form.get("catalog_model_id")) || null;
  if (makeId && !modelId) return { error: "Choose the model too, or say the car isn't listed." };
  if (makeId && modelId) {
    // The same car: what is stored stays exactly as it is.
    if (before?.catalog_make_id === makeId && before.catalog_model_id === modelId) return { identity: null };
    const row = await listedCar(makeId, modelId);
    if (!row) return { error: "That car isn't in the list any more. Choose it again." };
    return { identity: { ...row, catalog_make_id: makeId, catalog_model_id: modelId } };
  }
  const make = words(form, "make");
  if (!make) return { error: "Choose the car, or type at least its make." };
  return { identity: { make, model: words(form, "model") || null, catalog_make_id: null, catalog_model_id: null } };
}
