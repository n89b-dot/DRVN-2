import Form from "next/form";

import { HiddenField, SuggestingSearchField } from "@/components/ui";
import { cx } from "@/lib/format";
import { marketplacePath, type ListingFilters } from "@/lib/marketplace/state";

/** What a new search keeps: all but its own words and where the last one had got to. */
const KEPT = ["vehicle", "vyear", "fit", "condition", "brand", "min", "max", "location", "ymin", "ymax", "way", "sort"] as const;

/**
 * The Marketplace's own search on a phone (900px and down); wider, the top
 * bar has it. The same suggesting field as the bar's (parts, sellers, cars;
 * N-2): choosing a suggestion opens it, Enter searches here and keeps the
 * category, the car and the filters. Before the page's code has loaded it is
 * a plain GET form.
 */
export function PhoneSearch({ filters, className }: { filters: ListingFilters; className?: string }) {
  return (
    <Form action={marketplacePath(filters)} className={cx("min-[901px]:hidden", className)} role="search" data-parts-search>
      {KEPT.map((key) => (filters[key] ? <HiddenField key={key} name={key} value={filters[key]} /> : null))}
      <SuggestingSearchField
        key={filters.q ?? ""}
        label="Search parts"
        defaultValue={filters.q ?? ""}
        placeholder="Search parts"
        endpoint="/api/search/suggest"
        clear={filters.q ? "search" : "text"}
        className="w-full max-w-none"
      />
    </Form>
  );
}
