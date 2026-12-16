"use server";

import { canonicalPhotoUrl } from "@/lib/photo-urls";
import { signedOwnPhotoUrl } from "@/lib/supabase/photo-signing";
import { createClient } from "@/lib/supabase/server";

import { stillHeld } from "./kept-copy";

/** Which kept photos may come back, or that the server couldn't tell. */
export type PhotoPickUp = { checked: true; back: Record<string, string> } | { checked: false };

/**
 * The photos of a copy kept in the browser (6.3e) that may come back: each
 * the member's own upload the server still holds, for two more hours at
 * least, given back as a fresh signed link (the one kept had expired). Any
 * other is left out, so a photo whose file is gone never comes back.
 * Keyed by the address the copy held. When the server can't tell (no
 * session, a failed read, a link it couldn't sign) it says so: `checked:
 * false`, never an empty answer that would read as photos gone.
 */
export async function pickUpPhotos(urls: unknown): Promise<PhotoPickUp> {
  try {
    return await check(urls);
  } catch {
    return { checked: false };
  }
}

async function check(urls: unknown): Promise<PhotoPickUp> {
  if (!Array.isArray(urls)) return { checked: true, back: {} };
  const asked = urls.filter((url): url is string => typeof url === "string" && url.length <= 4096).slice(0, 12);
  if (!asked.length) return { checked: true, back: {} };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { checked: false };
  const canonical = new Map(asked.map((url) => [url, canonicalPhotoUrl(url)]));
  const { data, error } = await supabase
    .from("staged_uploads")
    .select("url, created_at, consumed_at")
    .eq("owner_id", user.id)
    .in("url", [...new Set(canonical.values())])
    .limit(12);
  if (error || !data) return { checked: false };
  const held = stillHeld(data, Date.now());
  const back: Record<string, string> = {};
  for (const [asked, url] of canonical) {
    if (!held.has(url)) continue;
    const signed = await signedOwnPhotoUrl(url, user.id);
    // Held but not signed: the photo is there, the link couldn't be made.
    if (signed === url) return { checked: false };
    back[asked] = signed;
  }
  return { checked: true, back };
}
