"use client";

import { useState, type ReactNode } from "react";

import { BottomSheet, CategoryShape, FilterButton } from "@/components/ui";

/**
 * The "Categories" button in the Marketplace's sticky row below 1024px, and
 * the sheet it opens: the same tiles and part types as the left column
 * (CategoryPicker, passed in), so there is one way to choose a category at
 * every width. While a category is chosen the pill is black and names it,
 * with its shape, and ends in a × back to all parts (the filters kept).
 */
export function CategorySheet({ chosen, label, slug, clearHref, children }: {
  /** Whether a category is chosen: the button is black. */
  chosen: boolean;
  /** Where you are, for the button's name: "Engine", "All parts". */
  label: string;
  /** The chosen category's slug, for its shape. */
  slug?: string;
  /** All parts, with the other filters kept: where the × goes. */
  clearHref: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FilterButton
        selected={chosen}
        clear={chosen ? { href: clearHref, label: "Show all parts" } : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Browse categories, now ${label}`}
        onClick={() => setOpen(true)}
      >
        {chosen ? (
          <>
            {slug ? <CategoryShape category={slug} className="h-4 w-4 shrink-0" /> : null}
            <span className="fbtn__words">{label}</span>
          </>
        ) : (
          "Categories"
        )}
      </FilterButton>
      <BottomSheet open={open} onClose={() => setOpen(false)} label="Browse by category" title="Categories">
        {children}
      </BottomSheet>
    </>
  );
}
