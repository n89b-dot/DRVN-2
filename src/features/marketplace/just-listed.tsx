"use client";

import { useState } from "react";

import { PartCard, PartGrid } from "@/components/commerce";
import { FilterButton, FilterGroup, Statement, TextLink } from "@/components/ui";
import type { FrontShelf } from "@/lib/marketplace/front";
import { listHref, marketplaceHref, type ListingFilters } from "@/lib/marketplace/state";

/** "See all under $100": the range's name inside a sentence. */
const inSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/**
 * The newest parts, last on the front, with the price ranges that have any.
 * Pressing a range narrows this shelf in place (its parts came with the
 * page), and the link then opens that range on the list.
 */
export function JustListed({ shelves, filters, isLoggedIn, viewerId }: {
  shelves: FrontShelf[];
  /** The front's own address: the car, when one is chosen. */
  filters: ListingFilters;
  isLoggedIn: boolean;
  viewerId: string | null;
}) {
  const [pressed, setPressed] = useState<string | null>(null);
  const ranges = shelves.flatMap((shelf) => (shelf.range ? [shelf.range] : []));
  const range = ranges.find((one) => one.label === pressed) ?? null;
  const parts = shelves.find((shelf) => (shelf.range?.label ?? null) === (range?.label ?? null))?.parts ?? [];
  if (!shelves.length) return null;
  return (
    <section aria-labelledby="front-newest">
      <div className="front__head">
        <Statement as="h2" size="xs" id="front-newest">Just listed</Statement>
        <TextLink press href={listHref(filters, { min: range?.min, max: range?.max })}>
          {range ? `See all ${inSentence(range.label)}` : "See all parts"}
        </TextLink>
      </div>
      {ranges.length > 1 && (
        <FilterGroup ariaLabel="Price" className="!mt-0 !mb-4">
          {ranges.map((one) => (
            <FilterButton key={one.label} pressed={one === range} onClick={() => setPressed(one === range ? null : one.label)}>
              {one.label}
            </FilterButton>
          ))}
        </FilterGroup>
      )}
      <PartGrid label="Just listed" dense>
        {parts.map((part) => (
          <PartCard key={part.id} part={part} share isLoggedIn={isLoggedIn} viewerId={viewerId} path={marketplaceHref(filters)} />
        ))}
      </PartGrid>
    </section>
  );
}
