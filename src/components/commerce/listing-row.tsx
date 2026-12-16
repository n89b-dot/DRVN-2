import Link from "next/link";

import { Badge, type BadgeTone, Media, MEDIA_SIZES, RowMeta, RowTitle } from "@/components/ui";

/**
 * A seller's listing as a dense ledger row — cover plate, truncated title,
 * price, a state chip when it is not live (Sold, Reserved…) — linking to the part sheet. The row used by the
 * profile shopfront and the car sheet's "parts off this car" list, which
 * previously carried two byte-identical hand-rolled copies (both with raw
 * `<img>` tags that bypassed image optimization).
 *
 * For the marketplace/browse representation of a listing use `ListingCard`;
 * this row is for a *seller-scoped* list where provenance is already known.
 *
 * `form="stock"` is the seller's own stock (Selling's Your parts, My
 * Listings): a white row of its own, the photo (or the no-photo mark), the
 * title with how it ships, the car it came off, the price, and its state
 * always said (Live, Draft, Paused, Reserved, Sold). On a phone it stacks:
 * the photo beside the title, the price and state under it, the car last.
 */
export type ListingRowData = {
  id: string;
  title: string;
  /** Preformatted price string. */
  price: string;
  cover: string | null;
  status: string;
  /** Stock form: how it ships ("+ $85 shipping · Pickup available"). */
  delivery?: string | null;
  /** Stock form: the seller's car it came off ("2024 Lotus Emira"). */
  sourceCar?: string | null;
};

const STATE: Record<string, { label: string; tone: BadgeTone }> = {
  active: { label: "Live", tone: "live" },
  draft: { label: "Draft", tone: "spent" },
  paused: { label: "Paused", tone: "spent" },
  reserved: { label: "Reserved", tone: "neutral" },
  sold: { label: "Sold", tone: "spent" },
  archived: { label: "Archived", tone: "spent" },
};

function stateOf(status: string) {
  return STATE[status] ?? { label: status.charAt(0).toUpperCase() + status.slice(1), tone: "spent" as const };
}

export function ListingRow({
  listing,
  showStatus = true,
  form = "ledger",
}: {
  listing: ListingRowData;
  /** A state chip for rows that aren't live (Sold, Reserved, Paused). A
   *  list that should never show one (Home's recommendations) passes false. */
  showStatus?: boolean;
  /** `ledger`: a dense row in a RowList. `stock`: the seller's own part as a
   *  white row of its own, with how it ships, its car and its state. */
  form?: "ledger" | "stock";
}) {
  if (form === "stock") {
    const state = stateOf(listing.status);
    return (
      <Link href={`/listings/${listing.id}`} className="stockrow">
        <span className="stockrow__img">
          {/* No photo, or one that fails to load, shows the no-photo mark. */}
          <Media src={listing.cover ?? undefined} alt="" className="h-full w-full" sizes={MEDIA_SIZES.row} fallback="part" />
        </span>
        <span className="stockrow__part">
          <RowTitle as="span" className="block">{listing.title}</RowTitle>
          {listing.delivery ? <RowMeta as="span" className="block">{listing.delivery}</RowMeta> : null}
        </span>
        {listing.sourceCar ? (
          <RowMeta as="span" className="stockrow__car">From your {listing.sourceCar}</RowMeta>
        ) : null}
        <span className="stockrow__price">{listing.price}</span>
        <span className="stockrow__state">
          <Badge tone={state.tone}>{state.label}</Badge>
        </span>
      </Link>
    );
  }
  const live = listing.status === "active";
  return (
    <Link href={`/listings/${listing.id}`} className="order">
      <span className="order__img">
        <Media
          src={listing.cover ?? undefined}
          alt={listing.title}
          className="h-full w-full"
          sizes={MEDIA_SIZES.row}
        />
      </span>
      <span className="min-w-0">
        <RowTitle as="span" className="block truncate">{listing.title}</RowTitle>
        <RowMeta as="span" className="block">{listing.price}</RowMeta>
      </span>
      {/* Only an exception earns a chip. Every row in these lists is for sale,
          so a red "Live" on each one read as an alert and said nothing;
          Sold / Reserved / Paused are the states worth pointing at. */}
      {showStatus && !live && (
        <span className="order__actions">
          <Badge tone="spent">
            {listing.status === "sold" ? "Sold" : listing.status.charAt(0).toUpperCase() + listing.status.slice(1)}
          </Badge>
        </span>
      )}
    </Link>
  );
}
