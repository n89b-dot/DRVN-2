import { conditionLabel, formatPrice } from "@/lib/marketplace/taxonomy";
import { ogImageSource } from "@/lib/media-url";
import { vehicleLabel } from "@/lib/vehicles/label";

/**
 * The words DRVN says about itself to search engines and link previews.
 *
 * A source car is optional: a seller links one on the sell form or doesn't,
 * and plenty of good listings have none. So no public claim says every part
 * comes with its car; each one that mentions the car says it is there when
 * the seller links one (PRD: "every card CAN name the car the part came
 * off"). Keeping the descriptions in one place keeps that wording the same
 * everywhere it appears.
 */

/** Root layout: every page without a description of its own (PRD 2026-12 F-2). */
export const SITE_DESCRIPTION =
  "DRVN is the parts marketplace for modified cars. Sell what comes off yours, and buy parts off cars like it — with the car a part came off, when the seller links one.";

/** Landing page: the parts marketplace, tied to the visitor's own car (F-1). */
export const LANDING_DESCRIPTION =
  "The parts marketplace for modified cars. Sell what comes off yours, and shop parts off cars like it — with the car each part came off, when the seller links one.";

/** Landing share text and the line under its headline. */
export const LANDING_SUB =
  "Sell what comes off your car. Shop parts off cars like yours, with the car a part came off when the seller links one.";

export const MARKETPLACE_DESCRIPTION =
  "Buy used and take-off parts for modified cars. Filter by category, brand, condition and what fits your garage — and see the build a part came off, when the seller links one.";

export const MARKETPLACE_SHARE_TITLE = "DRVN Marketplace — parts for modified cars";

export const MARKETPLACE_SHARE_DESCRIPTION =
  "Used and take-off parts for modified cars, with the build a part came off when the seller links one.";

type ShareListing = { description: string | null; condition: string | null; price_cents: number };
type ShareSourceCar = {
  is_public: boolean | null;
  year?: number | string | null;
  make?: string | null;
  model?: string | null;
} | null;

/**
 * A listing's link-preview text. The seller's own description when there is
 * one; otherwise a line built from what the listing really says — its
 * condition (not "used" for a new part) and its car only when it has a
 * public source car a visitor could open.
 */
export function listingShareDescription(listing: ShareListing, sourceCar: ShareSourceCar): string {
  const own = listing.description?.trim();
  if (own) return own.slice(0, 155);
  const car = sourceCar?.is_public ? vehicleLabel(sourceCar) : "";
  return [
    conditionLabel(listing.condition),
    formatPrice(listing.price_cents),
    car ? `off a ${car}, on DRVN.` : "for sale on DRVN.",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * What a listing's share card shows (work review #132, N1048). The card is
 * an image DRVN generates beside the listing's page (Next serves it at
 * /listings/<id>/opengraph-image-<hash>, since the page is in a route
 * group; the page's og:image names it), so the link a
 * chat or a search engine keeps is ours and does not run out. The listing's
 * own photo is a signed link that stops working within two hours; it used to
 * be the share image itself, and a pasted listing lost its picture when the
 * preview was fetched again.
 *
 * The photo is drawn only for a listing a visitor can open: on sale, reserved
 * (in someone's checkout, or held by an accepted offer; the page shows it with
 * a Reserved badge), or sold. And only from a signed link to our own storage
 * (ogImageSource): the card renderer fetches it from our server. A link is
 * most often pasted while a part is reserved, and a chat keeps the preview it
 * first fetched, so that card must be the whole card (review of #244).
 */
export type ListingShareCard = { title: string; price: string; label: "For sale" | "Reserved" | "Sold" | "On DRVN"; photo: string | null };

const OPEN_LABEL: Record<string, ListingShareCard["label"]> = { active: "For sale", reserved: "Reserved", sold: "Sold" };

export function listingShareCard(
  listing: { title: string | null; price_cents: number; status: string } | null,
  firstPhotoUrl: string | null | undefined,
): ListingShareCard {
  if (!listing) return { title: "A part on DRVN", price: "", label: "On DRVN", photo: null };
  const label = Object.hasOwn(OPEN_LABEL, listing.status) ? OPEN_LABEL[listing.status] : null;
  const open = label !== null;
  const title = (listing.title ?? "").replace(/\s+/g, " ").trim();
  return {
    title: title ? (title.length > 90 ? `${title.slice(0, 89)}…` : title) : "A part on DRVN",
    price: open ? formatPrice(listing.price_cents) : "",
    label: label ?? "On DRVN",
    photo: open ? ogImageSource(firstPhotoUrl) : null,
  };
}

/** A seller's name on a part's share image: their own name, or their handle. */
export function sellerShareName(seller: { display_name: string | null; username: string | null } | null): string | null {
  const name = seller?.display_name?.replace(/\s+/g, " ").trim();
  if (name) return name.length > 40 ? `${name.slice(0, 39)}…` : name;
  return seller?.username ? `@${seller.username}` : null;
}

/**
 * What a car's share image shows (Tuner 7.3e): its year make model, never a
 * name (a car has none), and the member's own photo, only for a public car
 * and only from our own storage (ogImageSource). A car nobody can open is
 * "A car on DRVN", with no photo.
 */
export function carShareCard(
  car: { year: number | string | null; make: string | null; model: string | null; is_public: boolean | null; cover_image_url: string | null } | null,
): { title: string; photo: string | null } {
  if (!car?.is_public) return { title: "A car on DRVN", photo: null };
  const title = vehicleLabel({ year: car.year, make: car.make, model: car.model });
  return { title: title || "A car on DRVN", photo: ogImageSource(car.cover_image_url) };
}

/** Up to two initials from a name or a handle ("Marisol Apex" → "MA"). */
export function initialsOf(name: string): string {
  const words = name.replace(/^@/, "").split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words.slice(0, 1);
  return letters.map((word) => [...word][0]?.toUpperCase() ?? "").join("") || "D";
}

/**
 * What a member's share image shows (Tuner 7.3e): their name, their handle,
 * their avatar (a public bucket, a permanent address) or initials, and their
 * public cars by year make model, the main car first, at most four.
 */
export function profileShareCard(
  profile: { username: string | null; display_name: string | null; avatar_url: string | null; main_car_id?: string | null } | null,
  cars: { id: string; year: number | string | null; make: string | null; model: string | null }[],
): { name: string; handle: string; initials: string; avatar: string | null; cars: string[] } {
  if (!profile) return { name: "A member of DRVN", handle: "", initials: "D", avatar: null, cars: [] };
  const handle = profile.username ? `@${profile.username}` : "";
  const name = profile.display_name?.replace(/\s+/g, " ").trim() || handle || "A member of DRVN";
  const ordered = [...cars].sort((a, b) => Number(b.id === profile.main_car_id) - Number(a.id === profile.main_car_id));
  return {
    name,
    handle,
    initials: initialsOf(name),
    avatar: ogImageSource(profile.avatar_url),
    cars: ordered.map((car) => vehicleLabel({ year: car.year, make: car.make, model: car.model })).filter(Boolean).slice(0, 4),
  };
}
