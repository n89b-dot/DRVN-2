/** The answer to "did this edit request commit?" (`checkListingEdit`). */
export type EditCheck =
  | { outcome: "saved"; version: string }
  | { outcome: "not_found" | "unavailable" };

/**
 * What the form's earlier saves — sent, never answered, then replaced by a
 * changed draft — came to:
 *  - `saved`: one committed. `version` is the listing version it produced,
 *    which the next save must expect. Every such save started from the same
 *    version, so at most one can have committed.
 *  - `none`: the server has no record of any. Not proof one can't still
 *    land — unless the listing has since been found changed (a conflict), in
 *    which case none of them ever can.
 *  - `unknown`: at least one couldn't be checked, and none is known saved.
 */
export type EarlierEdits =
  | { outcome: "saved"; version: string }
  | { outcome: "none" }
  | { outcome: "unknown" };

/** Asks, read-only, about each earlier request until one turns out saved. */
export async function settleEarlierEdits(
  requestIds: readonly string[],
  check: (requestId: string) => Promise<EditCheck>,
): Promise<EarlierEdits> {
  let unknown = false;
  for (const requestId of requestIds) {
    const answer = await check(requestId);
    if (answer.outcome === "saved") return { outcome: "saved", version: answer.version };
    if (answer.outcome === "unavailable") unknown = true;
  }
  return unknown ? { outcome: "unknown" } : { outcome: "none" };
}

/**
 * Identifies a draft: the same fields against the same listing version are
 * the same edit and keep their request id. The request id itself is left out.
 */
export function editFingerprint(formData: FormData): string {
  return JSON.stringify(
    [...formData.entries()]
      .filter(([key]) => key !== "request_id")
      .map(([key, value]) => [key, key === "image_urls" ? photosWithoutSizes(String(value)) : String(value)]),
  );
}

/** The request an edit is sent under. */
export type EditRequest = { id: string; fingerprint: string; unconfirmed: boolean };

/**
 * The request a submit of the edit form goes under: the same draft keeps its
 * request id, so a retry can't be applied twice; a changed draft gets a new
 * one, and the one it replaces is handed back to be checked later when it was
 * sent and never answered.
 */
export function requestForEdit(
  current: EditRequest | null,
  formData: FormData,
  newId: () => string,
): { request: EditRequest; earlier: string | null } {
  const fingerprint = editFingerprint(formData);
  if (current?.fingerprint === fingerprint) return { request: current, earlier: null };
  return {
    request: { id: newId(), fingerprint, unconfirmed: false },
    earlier: current?.unconfirmed ? current.id : null,
  };
}

/** The photos without their sizes (Tuner 5.1): the form measures a photo by
 *  itself, so a size that arrives between two submits is not a change the
 *  member made, and the edit keeps its request id. */
function photosWithoutSizes(value: string): string {
  try {
    const photos: unknown = JSON.parse(value);
    if (!Array.isArray(photos)) return value;
    return JSON.stringify(
      photos.map((photo) => {
        if (!photo || typeof photo !== "object") return photo;
        return Object.fromEntries(Object.entries(photo).filter(([key]) => key !== "width" && key !== "height"));
      }),
    );
  } catch {
    return value;
  }
}
