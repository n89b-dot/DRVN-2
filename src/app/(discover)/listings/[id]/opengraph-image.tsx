import { ImageResponse } from "next/og";
import { connection } from "next/server";

import { shareImageOptions } from "@/lib/fonts/og";
import { PartShare, SHARE_SIZE } from "@/lib/share-card/cards";
import { listingShareCard, sellerShareName } from "@/lib/share-copy";
import { createPublicClient } from "@/lib/supabase/public";
import { PUBLIC_MAX_AGE } from "@/lib/supabase/public-cache";

export const alt = "A part for sale on DRVN";
export const size = SHARE_SIZE;
export const contentType = "image/png";

/**
 * The share image for a part (work review #132, N1048; drawn in Tuner 7.3e):
 * its photo at the left, For sale / Reserved / Sold, its name, its price
 * (none once sold) and its seller. Read as a signed-out visitor, so a draft,
 * paused or removed listing gives an image with no photo and no price. The
 * photo is fetched here, on our server, from a link signed for this render;
 * what a chat or a search engine keeps is this route's own address.
 */
export default async function ListingCard({ params }: { params: Promise<{ id: string }> }) {
  // Made for each request and never stored by the framework: an image drawn
  // while the photo signer had no answer has no photo, and must not be the
  // one everyone gets afterwards (src/lib/photo-copies.ts).
  await connection();
  const { id } = await params;
  // As old as the listing page's own copy may be, no older: a price or a sale shows here when it shows there.
  const supabase = createPublicClient({ maxAge: PUBLIC_MAX_AGE.commerce, kinds: ["listings", "profiles"] });
  const [{ data: listing }, { data: photos }] = await Promise.all([
    supabase.from("listings").select("id, title, price_cents, status, seller_id").eq("id", id).maybeSingle(),
    supabase.from("listing_images").select("url, position").eq("listing_id", id).order("position").limit(1),
  ]);
  const card = listingShareCard(listing, photos?.[0]?.url);
  const { data: seller } =
    listing?.seller_id && card.label !== "On DRVN"
      ? await supabase.from("profiles").select("display_name, username").eq("id", listing.seller_id).maybeSingle()
      : { data: null };
  // Sold shows no price: the part isn't for sale any more.
  const price = card.label === "Sold" ? "" : card.price;

  return new ImageResponse(
    <PartShare title={card.title} label={card.label} price={price} seller={sellerShareName(seller)} photo={card.photo} />,
    await shareImageOptions(size),
  );
}
