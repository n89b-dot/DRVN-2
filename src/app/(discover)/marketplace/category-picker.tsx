import { CategoryShape, FilterGroup, FilterLink, Icon, TileHead } from "@/components/ui";
import { categoryHref, type ListingFilters } from "@/lib/marketplace/state";
import { CATEGORIES, type Category } from "@/lib/marketplace/taxonomy";

/**
 * The Marketplace's categories (PRD M-13; Tuner 6.1b): "All parts" across
 * the row, then the six categories as tiles, each its shape over its name,
 * three across. The chosen one is black and the black slides to the next
 * choice. Under the chosen category, its part types as smaller pills.
 *
 * Every category and every part type always shows, and nothing on them is
 * a count: what is listed today changes, and a list whose pills come and go
 * is a list nobody learns. An empty one says so on its own page.
 *
 * Choosing one is going somewhere, not ticking a box: plain links, each
 * carrying the search and filters in use (`categoryHref`), and the chosen
 * one is the page you are on (`aria-current="page"`). The left column
 * shows it from 1024px, under its "Categories" heading (`titled`); below
 * that the "Categories" sheet does, which has its own.
 */
export function CategoryPicker({
  category,
  subcategory,
  filters = {},
  titled = false,
}: {
  /** Heads it "Categories", as the left column's Filters are headed. */
  titled?: boolean;
  category?: Category | null;
  subcategory?: string | null;
  filters?: ListingFilters;
}) {
  const types = category?.subcategories;
  return (
    <div className="grid gap-4">
      {titled && <TileHead label="Categories" className="!mb-0" />}
      <FilterGroup as="nav" ariaLabel="Browse by category" tiles>
        <FilterLink href={categoryHref(filters)} selected={!category} aria-current={category ? undefined : "page"}>
          <Icon name="grid" className="h-5 w-5" />
          All parts
        </FilterLink>
        {CATEGORIES.map((c) => (
          <FilterLink key={c.slug} href={categoryHref(filters, c.slug)} tile selected={c.slug === category?.slug} aria-current={c.slug === category?.slug ? (subcategory ? "true" : "page") : undefined}>
            <CategoryShape category={c.slug} className="h-8 w-8" />
            {c.label}
          </FilterLink>
        ))}
      </FilterGroup>
      {category && types && types.length > 0 && (
        <FilterGroup key={category.slug} deal as="nav" ariaLabel={`${category.label} part types`} sub className="!m-0">
          <FilterLink href={categoryHref(filters, category.slug)} selected={!subcategory} aria-current={subcategory ? undefined : "page"}>
            All {category.label}
          </FilterLink>
          {types.map((sub) => (
            <FilterLink key={sub.slug} href={categoryHref(filters, category.slug, sub.slug)} selected={sub.slug === subcategory} aria-current={sub.slug === subcategory ? "page" : undefined}>
              {sub.label}
            </FilterLink>
          ))}
        </FilterGroup>
      )}
    </div>
  );
}
