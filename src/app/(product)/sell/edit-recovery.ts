/** The agent's limits on a listing as read back: handling offers, saved
 *  but paused, none, or not read. */
export type AgentInPlace = "on" | "paused" | "off" | null;

/**
 * The answer to "did this edit request commit?" (`checkListingEdit`). When
 * it did, also what is in place now (round 9, finding 11): whether the
 * listing is live, and the agent's limits on it. null where unread.
 */
export type EditCheck =
  | { outcome: "saved"; version: string; live?: boolean | null; agent?: AgentInPlace }
  | { outcome: "not_found" | "unavailable" };

/** What a lost save asked for besides the edit: to publish, and the agent
 *  on or off (null when the form had no agent block). */
export type EditAsked = { publishing: boolean; agent: "on" | "off" | null };

/**
 * What the form says once a save whose answer was lost turns out committed
 * (round 9, finding 11): which of publishing and the agent's limits is in
 * place, never "updated" alone when either was asked for and isn't.
 */
export function recoveredEditSaid(asked: EditAsked, check: Extract<EditCheck, { outcome: "saved" }>): { ok?: string; error?: string } {
  const agent = check.agent ?? null;
  const agentNote = (() => {
    if (!asked.agent) return null;
    if (agent === null) return "we couldn't check whether your agent's limits are set";
    if (asked.agent === "on" && agent === "paused") return "your agent's limits are saved, but it is paused and isn't handling offers";
    if (asked.agent === "on" && agent !== "on") return "your agent's limits aren't set. Save again to set them";
    if (asked.agent === "off" && agent !== "off") return "your agent is still handling offers. Save again to turn it off";
    return null;
  })();
  if (asked.publishing) {
    if (check.live === false) return { error: "Saved as a draft, but not published. Publish again to put it on the market." };
    if (check.live !== true) return { error: "Saved, but we couldn't check whether it was published. Reload the page to see." };
    // The agent's limits are set only once it is live.
    return { ok: agentNote ? `Published. It's on the market now, but ${agentNote}.` : "Published. It's on the market now." };
  }
  return agentNote ? { ok: `Listing updated, but ${agentNote}.` } : { ok: "Listing updated." };
}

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
