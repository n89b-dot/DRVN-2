"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { marketplaceHref, type ListingFilters } from "@/lib/marketplace/state";
import { PlainSelect } from "@/components/ui";
import { cx } from "@/lib/format";

/**
 * The Marketplace's sort: in the sticky row below 1024px, at the head of
 * the results from 1024px (one of the two is drawn at any width). Sorting navigates from applied URL
 * state, so unsaved filter drafts cannot leak into the request. Its named
 * field also carries the selected sort through subsequent searches.
 */
export function SortSelect({ value, filters, className }: { value?: string; filters: ListingFilters; className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <>
    <PlainSelect name="sort" value={value ?? "newest"} className={cx("sortsel", className)} aria-label="Sort results" aria-busy={pending} data-marketplace-pending={pending} onChange={(event) => { const sort = event.currentTarget.value; startTransition(() => router.push(marketplaceHref(filters, { sort, page: undefined }))); }}>
      {/* Words, not arrows. */}
      <option value="newest">Newest</option>
      <option value="price_asc">Price: low to high</option>
      <option value="price_desc">Price: high to low</option>
    </PlainSelect>
    {pending && <span role="status" className="sr-only">Updating parts…</span>}
    </>
  );
}
