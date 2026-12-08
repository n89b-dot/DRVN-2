import { ListingCard, Mosaic, type ListingCardData } from "@/components/ui";
import { ListingCartButton } from "@/features/commerce/quick-commerce";

/**
 * A grid of parts on Home: the Marketplace's own grid and its own card
 * (H-8), with Save and Add to cart exactly as the Marketplace has them. Home
 * never holds a member's own part or one that is not for sale, so there is
 * no "Yours" or sold state to draw here.
 *
 * The Marketplace's grid wrapper around the shared Mosaic, as
 * `MarketplaceResults` has it, so its columns and phone spacing apply
 * unchanged. Used by the server page and by the "Show more" blocks, so it
 * has no state of its own.
 */
export function HomePartsGrid({
  cards,
  label,
  eagerFirst = false,
}: {
  cards: ListingCardData[];
  /** Accessible name for the list ("Parts for your 2003 BMW M3"). */
  label: string;
  /** The first photo on the page loads eagerly. */
  eagerFirst?: boolean;
}) {
  return (
    <div className="marketplace-grid">
      <Mosaic commerce label={label}>
        {cards.map((listing, index) => (
          <ListingCard
            key={listing.id}
            listing={listing}
            variant="shopping"
            eager={eagerFirst && index === 0}
            save={{ isLoggedIn: true, path: "/home" }}
            actions={<ListingCartButton listingId={listing.id} title={listing.title} />}
          />
        ))}
      </Mosaic>
    </div>
  );
}
