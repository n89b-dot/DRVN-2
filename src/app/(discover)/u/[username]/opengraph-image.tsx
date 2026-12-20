import { ImageResponse } from "next/og";
import { connection } from "next/server";

import { shareImageOptions } from "@/lib/fonts/og";
import { ProfileShare, SHARE_SIZE } from "@/lib/share-card/cards";
import { profileShareCard } from "@/lib/share-copy";
import { createPublicClient } from "@/lib/supabase/public";

export const alt = "A member of DRVN";
export const size = SHARE_SIZE;
export const contentType = "image/png";

/**
 * The share image for a member (Tuner 7.3e): their photo or initials, their
 * name and handle, and their public cars by year make model. Read as a
 * signed-out visitor: a private car is never named here.
 */
export default async function ProfileCard({ params }: { params: Promise<{ username: string }> }) {
  // Made for each request, like the part's and the car's.
  await connection();
  const { username } = await params;
  const supabase = createPublicClient({ maxAge: 300, kinds: ["profiles", "cars"] });
  const { data: profile } = await supabase.from("profiles").select("id, username, display_name, avatar_url, main_car_id").eq("username", username).maybeSingle();
  const { data: cars } = profile
    ? await supabase.from("cars").select("id, year, make, model").eq("owner_id", profile.id).eq("is_public", true).order("created_at").limit(8)
    : { data: [] };
  const card = profileShareCard(profile, cars ?? []);

  return new ImageResponse(
    <ProfileShare name={card.name} handle={card.handle} initials={card.initials} avatar={card.avatar} cars={card.cars} />,
    await shareImageOptions(size),
  );
}
