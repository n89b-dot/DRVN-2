"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { marketplaceHref, type ListingFilters } from "@/lib/marketplace/state";
import { PlainSelect } from "@/components/ui";

/**
 * Compact sort control for the discovery toolbar.
 *
 * One visible control at every width. Sorting navigates from applied URL
 * state, so unsaved filter drafts cannot leak into the request. Its named
 * field also carries the selected sort through subsequent searches.
 */
export function SortSelect({ value, filters }: { value?: string; filters: ListingFilters }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <>
    <PlainSelect name="sort" value={value ?? "newest"} className="ctl sortsel" aria-label="Sort results" aria-busy={pending} data-marketplace-pending={pending} onChange={(event) => { const sort = event.currentTarget.value; startTransition(() => router.push(marketplaceHref(filters, { sort, page: undefined }))); }}>
      {/* Words, not arrows. `.sortsel` sizes the control to the chosen
          option where the browser can (field-sizing), so the longest label
          no longer decides whether the toolbar fits one row. */}
      <option value="newest">Newest</option>
      <option value="price_asc">Price: low to high</option>
      <option value="price_desc">Price: high to low</option>
    </PlainSelect>
    {pending && <span role="status" className="sr-only">Updating parts…</span>}
    </>
  );
}
