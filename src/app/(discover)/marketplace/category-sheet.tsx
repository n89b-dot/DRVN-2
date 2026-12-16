"use client";

import { useState, type ReactNode } from "react";

import { BottomSheet, FilterButton, SectionLabel } from "@/components/ui";

/**
 * The "Categories" button in the Marketplace's sticky row below 1024px, and
 * the sheet it opens: the same tiles and part types as the left column
 * (CategoryPicker, passed in), so there is one way to choose a category at
 * every width. Black while a category is chosen.
 */
export function CategorySheet({ chosen, label, children }: {
  /** Whether a category is chosen: the button is black. */
  chosen: boolean;
  /** Where you are, for the button's name: "Engine", "All parts". */
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FilterButton
        selected={chosen}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Browse categories, now ${label}`}
        onClick={() => setOpen(true)}
      >
        Categories
      </FilterButton>
      <BottomSheet open={open} onClose={() => setOpen(false)} label="Browse by category">
        <SectionLabel variant="heading">Categories</SectionLabel>
        {children}
      </BottomSheet>
    </>
  );
}
