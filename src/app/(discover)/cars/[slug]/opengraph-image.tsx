import { ImageResponse } from "next/og";
import { connection } from "next/server";

import { shareImageOptions } from "@/lib/fonts/og";
import { CarShare, SHARE_SIZE } from "@/lib/share-card/cards";
import { carShareCard } from "@/lib/share-copy";
import { createPublicClient } from "@/lib/supabase/public";

export const alt = "A car on DRVN";
export const size = SHARE_SIZE;
export const contentType = "image/png";

/**
 * The share image for a car (brief §AB; drawn in Tuner 7.3e): the member's
 * own photo at the left and its year make model beside it, never over the
 * photo. A car with no photo, or one nobody can open, shows the grey block
 * with the garage mark.
 */
export default async function CarCard({ params }: { params: Promise<{ slug: string }> }) {
  // Made for each request and never stored by the framework: an image drawn
  // while the photo signer had no answer has no photo, and must not be the
  // one everyone gets afterwards (src/lib/photo-copies.ts).
  await connection();
  const { slug } = await params;
  const supabase = createPublicClient({ maxAge: 300, kinds: ["cars", "profiles"] });
  const { data: car } = await supabase.from("cars").select("make, model, year, cover_image_url, is_public").eq("slug", slug).maybeSingle();
  // The renderer fetches the photo from our server, so only our own public
  // storage is ever a destination (N55): carShareCard asks ogImageSource.
  const card = carShareCard(car);

  return new ImageResponse(<CarShare title={card.title} photo={card.photo} />, await shareImageOptions(size));
}
