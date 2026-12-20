import type { PartFit } from "@/lib/marketplace/fitment";

export type ListingCardSeller = {
  name: string;
  /** For the link to their store — the Parts tab on their profile (P-6). */
  username?: string | null;
  avatar_url?: string | null;
  /** How many other parts this seller has live (M-5). The cheapest trust
   *  signal in the product: eleven parts reads differently from one wheel. */
  active_count?: number;
  /** Average rating as a display string ("4.8"). Null when unrated.
   *  NOT rendered on the marketplace card — M-5 rules it out, because a
   *  seller rating on a browse card invites comparing people rather than
   *  parts. It stays on the item page and the store's trust strip. */
  rating?: string | null;
  /** How many reviews back the rating. */
  review_count?: number;
};

/**
 * The one shape every listing card renders from — Marketplace results, Home
 * recommendations, PDP rails, Saved. `hydrateListingCards` (lib/marketplace/
 * query.ts) fills it; surfaces only add per-viewer signals on top.
 */
export type ListingCardData = {
  id: string;
  title: string;
  price_cents: number;
  /** Shipping in cents: 0 = shipping included, >0 = added at checkout.
   *  Omitted/null when the caller didn't load it — the card stays silent
   *  rather than implying free shipping. */
  shipping_cents?: number | null;
  condition: string | null;
  location: string | null;
  cover_url: string | null;
  /** The cover photo's shape from its recorded size (Tuner 5.1,
   *  `photoShape`): 4:3 when it is 1.15 times as wide as tall or more,
   *  "square" for a square or upright one, 4:3 when the size isn't known.
   *  Unset draws 4:3. */
  cover_shape?: "wide" | "square" | null;
  /** What is known about fit for one of the viewer's cars: the kind of
   *  evidence and which car (FT-3). The card says it in the words of
   *  `fitLine` in `src/lib/marketplace/fitment.ts` (FT-1), or says nothing. */
  fit?: PartFit | null;
  /** Why this card is in a section, when the reason is not about fit: Home's
   *  "You follow {name}" (H-9). One line, drawn in place of the fit line. */
  shown_because?: string | null;
  allows_collection?: boolean;
  shipping_mode?: "flat" | "drvn" | "pickup_only";
  /** The car this part came off — "2003 BMW M3". The provenance line. */
  source_car_name?: string | null;
  /** The source car's public build-sheet slug, when the build is public —
   *  the provenance line links to it. Null for private or unlinked cars. */
  source_car_slug?: string | null;
  /** Manufacturer part number — what a buyer cross-references against. */
  part_number?: string | null;
  /** Who made the part (M-6). */
  brand?: string | null;
  /** How far this part has been driven (M-7), with its unit. */
  part_miles?: number | null;
  part_miles_unit?: string | null;
  /** The seller's own one-line description of the part — the first line of
   *  the listing body, not a generated summary. */
  summary?: string | null;
  /** How many people are watching. Omitted (not 0) when unknown. */
  watch_count?: number;
  /** Seller trust line. Omitted when the caller didn't load it. */
  seller?: ListingCardSeller | null;
  /** The part's kind and type (taxonomy slugs), where the caller read them:
   *  Home narrows the parts it already has by them as a choice is made. */
  category?: string | null;
  subcategory?: string | null;
  /** Who is selling — lets a surface hide purchase controls on the
   *  viewer's own listing without another round trip. */
  seller_id?: string | null;
  /** Non-active state ("sold", "reserved") — said in words beside the
   *  price, never on the photo. */
  status_flag?: string | null;
  /** Whether the viewer has saved (is watching) this listing. */
  viewer_saved?: boolean;
  /** Public likes (0037). */
  like_count?: number;
  viewer_liked?: boolean;
  /** Buyer questions on the listing — the card's comment count. */
  question_count?: number;
};
