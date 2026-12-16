
import { conditionLabel } from "@/lib/marketplace/taxonomy";
import { clearRefinements, marketplaceHref, refinementCount } from "@/lib/marketplace/state";
import { ActiveFilterChip, FilterLabel, TextLink } from "@/components/ui";

type Filters = Record<string, string | undefined>;

function href(basePath: string, filters: Filters, remove: string[]) {
  if (basePath.startsWith("/marketplace")) {
    return marketplaceHref(filters, Object.fromEntries([...remove, "page"].map(key => [key, undefined])));
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (!value || remove.includes(key) || key === "page") continue;
    search.set(key, value);
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/**
 * Active-filter readout — one removable chip per applied filter, plus
 * "Clear filters". Renders nothing when no filters are on, so the browse
 * state stays clean. The search is not a filter: it is in the field (with
 * its own clear) and in the results' heading, so it has no chip here. Nor
 * is the vehicle: it is the black pill in the vehicle row just above, with
 * its own Clear vehicle, and a chip under it named it a second time.
 * `clear={false}` leaves "Clear filters" out, for when nothing matches and
 * the empty state offers it. Each chip is a link back to the same path with that
 * one filter dropped (and `page` reset), so it works without client JS
 * and is announced as "Remove filter: …" to screen readers.
 */
export function ActiveFilters({
  basePath,
  filters,
  fitCarLabel,
  clear = true,
}: {
  clear?: boolean;
  basePath: string;
  filters: Filters;
  fitCarLabel?: string | null;
}) {
  const chips: { keys: string[]; label: string }[] = [];

  if (filters.ymin || filters.ymax) chips.push({ keys: ["ymin", "ymax"], label: `Source-car year: ${filters.ymin ?? "Any"}–${filters.ymax ?? "Any"}` });
  if (filters.condition) {
    const label = conditionLabel(filters.condition);
    if (label) chips.push({ keys: ["condition"], label });
  }
  if (filters.min || filters.max) {
    const label =
      filters.min && filters.max
        ? `$${filters.min}–$${filters.max}`
        : filters.min
          ? `From $${filters.min}`
          : `Up to $${filters.max}`;
    chips.push({ keys: ["min", "max"], label });
  }
  // M-6: a filter that is counted on the Filters control has to be
  // removable where the others are, or "Filters 1" points at nothing.
  if (filters.brand) chips.push({ keys: ["brand"], label: `Brand: ${filters.brand}` });
  if (filters.location) chips.push({ keys: ["location"], label: filters.location });
  if (filters.fit === "1") {
    chips.push({
      keys: ["fit"],
      label: fitCarLabel ? `Potential matches for ${fitCarLabel}` : "Potential garage matches",
    });
  }

  if (!chips.length) return null;

  return (
    <div className="filterchips" role="group" aria-label="Active filters">
      <FilterLabel>Filtered by</FilterLabel>
      {chips.map((chip) => (
        <ActiveFilterChip
          key={chip.keys.join("-")}
          href={href(basePath, filters, chip.keys)}
          label={`Remove filter: ${chip.label}`}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{chip.label}</span>
        </ActiveFilterChip>
      ))}
      {clear && refinementCount(filters) > 0 && <TextLink href={marketplaceHref(clearRefinements(filters))}>Clear filters</TextLink>}
    </div>
  );
}
