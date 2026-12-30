"use client";

import { useState } from "react";

import { CategoryShape, FilterLink, Icon, Pressable } from "@/components/ui";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import type { ListingFilters } from "@/lib/marketplace/state";

/**
 * Every category with its part types, for the Category pill. Wide, a
 * category's name opens it and its part types stand under it; on a phone its
 * name unfolds them, one category at a time, with the whole category first.
 */
export function CategoryIndex({ shown, phone, hrefFor, onChoose }: {
  shown: ListingFilters;
  /** In the phone's sheet. */
  phone: boolean;
  hrefFor: (to: ListingFilters) => string;
  onChoose: (to: ListingFilters) => void;
}) {
  const [unfolded, setUnfolded] = useState(shown.category);
  const sub = (category: string, slug: string | undefined, label: string) => {
    const to = { category, subcategory: slug };
    return (
      <li key={slug ?? "all"}>
        <FilterLink
          href={hrefFor(to)}
          selected={shown.category === category && shown.subcategory === slug}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            onChoose(to);
          }}
        >
          {label}
        </FilterLink>
      </li>
    );
  };
  return (
    <div className="catindex">
      {CATEGORIES.map((category) => {
        const open = !phone || unfolded === category.slug;
        return (
          <section key={category.slug} className="catindex__cat" aria-label={category.label}>
            <Pressable
              className="catindex__head"
              aria-expanded={phone ? open : undefined}
              onClick={() => {
                if (phone) setUnfolded(open ? undefined : category.slug);
                else onChoose({ category: category.slug, subcategory: undefined });
              }}
            >
              <CategoryShape category={category.slug} className="catindex__shape" />
              <span className="min-w-0">{category.label}</span>
              <span className="catindex__go" aria-hidden="true"><Icon name="arrow-right" /></span>
            </Pressable>
            {open && (
              <ul className="catindex__subs">
                {phone && sub(category.slug, undefined, `All ${category.label}`)}
                {category.subcategories.map((type) => sub(category.slug, type.slug, type.label))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
