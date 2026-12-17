"use server";

import { reportError } from "@/lib/monitoring";
import { revalidatePath } from "@/lib/revalidate";
import { createClient } from "@/lib/supabase/server";

export type ClearState = { error?: string; cleared?: number } | null;

/** saved_page returns at most 101 rows a call. */
const BATCH = 101;
/** Twenty batches: two thousand saves of parts that are gone is far more
 *  than anyone makes; past that the line stays and Clear them goes on. */
const ROUNDS = 20;

/**
 * "Clear them": lets go of every save of a part the member can no longer
 * see (taken down, or back to a draft). Reads them a batch at a time from
 * the top, as saved_page knows them, and deletes that batch, until none
 * are left. Only the member's own saves: RLS ("users manage own saves")
 * and the user_id filter both say so.
 */
export async function clearUnavailableSaves(): Promise<ClearState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in again to clear them." };

  let cleared = 0;
  for (let round = 0; round < ROUNDS; round += 1) {
    const { data, error } = await supabase.rpc("saved_page", { p_collection: "unavailable_part", p_limit: BATCH });
    if (error) {
      reportError("[saved] failed to read unavailable saves", error);
      return { error: cleared ? `${cleared} cleared, but we couldn't read the rest. Try again.` : "We couldn't clear them. Try again.", cleared };
    }
    const ids = (data ?? []).map((row) => row.target_id);
    if (!ids.length) break;
    // rows-bounded: at most one batch of ids, BATCH rows.
    const removed = await supabase.from("saves").delete().eq("user_id", user.id).eq("target_type", "listing").in("target_id", ids);
    if (removed.error) {
      reportError("[saved] failed to clear unavailable saves", removed.error);
      return { error: cleared ? `${cleared} cleared, but the rest didn't. Try again.` : "We couldn't clear them. Try again.", cleared };
    }
    cleared += ids.length;
    if (ids.length < BATCH) break;
  }
  revalidatePath("/saved");
  return { cleared };
}
