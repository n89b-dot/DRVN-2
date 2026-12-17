"use server";

import { redirect } from "next/navigation";

import { NOTIFICATION_PREFS } from "@/lib/notification-prefs";
import { revalidatePath } from "@/lib/revalidate";
import { createClient } from "@/lib/supabase/server";

export type SettingState = { error?: string; ok?: string };

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/**
 * Notifications save as each switch moves (7.2, ruling 4). Each save sets
 * the one preference that moved, inside the database
 * (set_my_notification_pref), so a save from another tab, or of another
 * switch, is never written over (round 9, finding 19). A key the page
 * doesn't know is refused.
 */
export async function saveNotificationPref(key: string, on: boolean): Promise<SettingState> {
  const failed = { error: "That didn't save, so the switch is back as it was. Try again." };
  if (!NOTIFICATION_PREFS.some((p) => p.key === key) || typeof on !== "boolean") return failed;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("set_my_notification_pref", { p_key: key, p_on: on });
  if (error || data !== true) return failed;
  revalidatePath("/notifications");
  revalidatePath("/settings");
  return { ok: "Saved" };
}

/**
 * P-9: the lowest offer the sell form suggests, as a percent of the asking
 * price. A default for new listings, never applied to a live one. Below 10%
 * is a typo rather than an intent; empty clears it.
 */
export async function updateOfferFloor(_prev: SettingState, formData: FormData): Promise<SettingState> {
  const { supabase, user } = await requireUser();
  const raw = String(formData.get("default_offer_floor_pct") ?? "").trim();
  let pct: number | null = null;
  if (raw) {
    pct = Number(raw);
    if (!Number.isInteger(pct) || pct < 10 || pct > 100) {
      return { error: "Lowest offer must be a whole number between 10 and 100." };
    }
  }
  const { error } = await supabase.from("profiles").update({ default_offer_floor_pct: pct }).eq("id", user.id);
  if (error) return { error: "Couldn't save it. Try again." };
  revalidatePath("/settings");
  return { ok: "Saved" };
}
