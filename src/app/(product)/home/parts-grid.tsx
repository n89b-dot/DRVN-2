import { PartCard, PartGrid } from "@/components/commerce";
import type { ListingCardData } from "@/components/ui";

/**
 * A grid of parts on Home: the part card in its Home form (PRD M-14), in the
 * shared grid. Home never holds a member's own part or one that is not for
 * sale. Used by the server page and by the "Show more" blocks, so it has no
 * state of its own.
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
    <PartGrid label={label}>
      {cards.map((part, index) => (
        <PartCard key={part.id} part={part} form="home" isLoggedIn path="/home" eager={eagerFirst && index === 0} />
      ))}
    </PartGrid>
  );
}
