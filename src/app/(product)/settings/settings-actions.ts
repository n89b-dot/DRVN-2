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
 * Notifications save as each switch moves (7.2, ruling 4). The page sends
 * every preference each time, in the order they were changed, so the last
 * save holds what the member last saw; keys it doesn't know are dropped.
 */
export async function saveNotificationPrefs(prefs: Record<string, unknown>): Promise<SettingState> {
  const { supabase, user } = await requireUser();
  const whole = Object.fromEntries(NOTIFICATION_PREFS.map((p) => [p.key, prefs?.[p.key] !== false]));
  const { error } = await supabase
    .from("profiles")
    // Members can update only some profile columns; updated_at isn't one.
    .update({ notification_prefs: whole })
    .eq("id", user.id);
  if (error) return { error: "That didn't save, so the switch is back as it was. Try again." };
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
