import { CategoryShape, FilterGroup, FilterLink } from "@/components/ui";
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
 * carrying the search and filters in use (`categoryHref`). The left column
 * shows it from 1024px; below that the "Categories" sheet does.
 */
export function CategoryPicker({
  category,
  subcategory,
  filters = {},
}: {
  category?: Category | null;
  subcategory?: string | null;
  filters?: ListingFilters;
}) {
  const types = category?.subcategories;
  return (
    <div className="grid gap-4">
      <FilterGroup as="nav" ariaLabel="Browse by category" tiles>
        <FilterLink href={categoryHref(filters)} selected={!category}>
          All parts
        </FilterLink>
        {CATEGORIES.map((c) => (
          <FilterLink key={c.slug} href={categoryHref(filters, c.slug)} tile selected={c.slug === category?.slug}>
            <CategoryShape category={c.slug} />
            {c.label}
          </FilterLink>
        ))}
      </FilterGroup>
      {category && types && types.length > 0 && (
        <FilterGroup as="nav" ariaLabel={`${category.label} part types`} sub className="!m-0">
          <FilterLink href={categoryHref(filters, category.slug)} selected={!subcategory}>
            All {category.label}
          </FilterLink>
          {types.map((sub) => (
            <FilterLink key={sub.slug} href={categoryHref(filters, category.slug, sub.slug)} selected={sub.slug === subcategory}>
              {sub.label}
            </FilterLink>
          ))}
        </FilterGroup>
      )}
    </div>
  );
}
