"use client";

import Form from "next/form";
import { useRef, useState, type ReactNode } from "react";

import { CONDITIONS } from "@/lib/marketplace/taxonomy";
import {
  Button,
  Checkbox,
  FilterButton,
  FilterGroup,
  FinderRefineSheet,
  FormField,
  HiddenField,
  PlainInput,
  Select,
  SuggestingSearchField,
  SuggestionList,
  TextField,
  TileHead,
  useFieldErrors,
  type FieldErrors,
} from "@/components/ui";
import { cx } from "@/lib/format";
import { refinementCount } from "@/lib/marketplace/state";
import { readCents, whyNotMoney } from "@/lib/money";

import { SortSelect } from "./sort-select";

/**
 * The Marketplace's GET form: the search, the filters and the sort, which
 * submit to the current path as query params (every state is an address).
 *
 * Where each part sits (Tuner 6.1b):
 *
 *   Search  — the page's own field, on a phone (900px and down); wider, the
 *             top bar has it. Hidden or not, it carries the words in use.
 *             With no category chosen it is the first thing on the page.
 *   Row     — Filters · Categories · sort, held under the top bar as the
 *             parts scroll (FilterGroup `sticky`), below 1024px.
 *   Left    — from 1024px the categories (`sidebar`) and the filters sit in
 *             the left column, and the sort moves to the results' head.
 *   Filters — one set of fields: a sheet below 1024px, a block in the left
 *             column at or above it (FinderRefineSheet `inline="lg"`).
 *
 * The form draws no box of its own (`contents`), so the sticky row is held
 * for the whole page, not just the form's height. Its sort select carries
 * `sort` through a new search; `page` is deliberately not carried, so a new
 * search starts at page one.
 */
export function FilterBar({
  action,
  filters,
  showFitToggle,
  fitCarLabel,
  searchClassName = "mt-4",
  browse,
  sidebar,
  brands = [],
  conditions,
}: {
  action: string;
  filters: Record<string, string | undefined>;
  showFitToggle: boolean;
  /** The room over the phone's search field: less when it is the page's
   *  first thing than under a category's title. */
  searchClassName?: string;
  /** Names the garage car the fit filter refers to, when there's just one. */
  fitCarLabel?: string | null;
  /** The "Categories" button and its sheet, in the row below 1024px. */
  browse?: ReactNode;
  /** The categories, in the left column from 1024px. */
  sidebar?: ReactNode;
  /** Brands that actually have parts live (M-6); offered by name only. */
  brands?: { brand: string; total: number }[];
  /** Conditions that have parts listed; the others aren't offered (the
   *  selected one always is). Undefined when unknown: offer them all. */
  conditions?: readonly string[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [refineOpen, setRefineOpen] = useState(false);
  const activeCount = refinementCount(filters);
  // Prices are read as every typed amount is ("1,250", "$500"): a price that
  // isn't an amount is told why under the pair, and so is a maximum under
  // the minimum (DESIGN.md, "Validation").
  const fields = useFieldErrors({
    check: (data) => {
      const typed = { min: String(data.get("min") ?? ""), max: String(data.get("max") ?? "") };
      const found: FieldErrors = {};
      for (const name of ["min", "max"] as const) {
        const why = whyNotMoney(typed[name]);
        if (why) found[name] = why;
      }
      const low = readCents(typed.min);
      const high = readCents(typed.max);
      if (!found.min && !found.max && low !== null && high !== null && low > high) {
        found.max = "Maximum price must be at least the minimum price.";
      }
      return found;
    },
  });
  // One line under the pair. Two different problems are both said, each
  // with the field it is about.
  const priceError =
    fields.errors.min && fields.errors.max && fields.errors.min !== fields.errors.max
      ? `Minimum: ${fields.errors.min} Maximum: ${fields.errors.max}`
      : (fields.errors.min ?? fields.errors.max);

  return (
    // next/form: a search or a filter changes the page in place (no reload),
    // so the results can dim while they load and the parts that stay glide
    // (round 9, 26). Before the page's code has loaded it is a plain GET form.
    <Form ref={formRef} action={action} className="contents" role="search" data-parts-search {...fields.form}>
      {["vehicle", "vyear", "ymin", "ymax"].map(key => filters[key] ? <HiddenField key={key} name={key} value={filters[key]} /> : null)}
      {/* The same suggesting field as the bar's (parts, sellers, cars; N-2):
          choosing a suggestion opens it, Enter searches here and keeps the
          filters and the car chosen. */}
      <SuggestingSearchField
        label="Search parts"
        defaultValue={filters.q ?? ""}
        placeholder="Search parts"
        endpoint="/api/search/suggest"
        clear={filters.q ? "search" : "text"}
        className={cx(searchClassName, "min-[901px]:hidden")}
      />
      <FilterGroup sticky ariaLabel="Shop" className="filters--tools !mb-2 !mt-2 min-[1024px]:!hidden">
        <FilterButton
          selected={activeCount > 0}
          aria-haspopup="dialog"
          aria-expanded={refineOpen}
          onClick={() => setRefineOpen(true)}
        >
          {/* No count on the control (round 9, 23): the chosen filters are
              listed under the bar, each with its own ×. */}
          Filters
        </FilterButton>
        {browse}
        <SortSelect value={filters.sort} filters={filters} className="ml-auto" />
      </FilterGroup>
      {sidebar && <div className="hidden min-[1024px]:block">{sidebar}</div>}
      <FinderRefineSheet
        trigger={false}
        open={refineOpen}
        onOpenChange={setRefineOpen}
        /* M-3: a block in the left column at ≥1024px, the same fields as a sheet below it. */
        inline="lg"
        /* One footer row: Reset quiet on the left, Apply on the right. */
        actions={
          <>
            <Button type="button" variant="quiet" onClick={() => {
              const form = formRef.current;
              for (const key of ["condition", "brand", "location", "min", "max", "fit", "ymin", "ymax"]) {
                const field = form?.elements.namedItem(key);
                if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = false;
                else if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = "";
              }
              fields.show({});
            }}>Reset</Button>
            <Button type="submit" variant="live">Apply filters</Button>
          </>
        }
        onDismiss={() => {
          formRef.current?.reset();
          fields.show({});
        }}
      >
        {/* Below 1024px the sheet's own head says "Filters", beside its ×. */}
        <TileHead label="Filters" className="!mb-0 max-[1023.98px]:hidden" />
      {/* Labelled fields: a placeholder that is the only label vanishes
              the moment you type, and "Seller location (te…" truncated. */}
          <Select id="mkt-condition" label="Condition" name="condition" defaultValue={filters.condition ?? ""} className="w-full max-w-none" fieldClassName="!mb-0">
            <option value="">Any condition</option>
            {CONDITIONS.filter((c) => !conditions || conditions.includes(c.value) || c.value === filters.condition).map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
          {/* M-3 / M-6. A datalist rather than a select: the brand list grows
              every time somebody lists a part nobody has listed before, so the
              facet suggests what exists without refusing what doesn't. */}
          <TextField
            id="mkt-brand"
            label="Brand"
            name="brand"
            defaultValue={filters.brand ?? ""}
            placeholder="Any brand"
            list="marketplace-brands"
            className="w-full max-w-none"
            fieldClassName="!mb-0"
          />
          <SuggestionList id="marketplace-brands" options={brands.map((b) => b.brand)} />
          <TextField
            id="mkt-location"
            label="Ships from"
            name="location"
            defaultValue={filters.location ?? ""}
            placeholder="City, region or country"
            className="w-full max-w-none"
            fieldClassName="!mb-0"
          />
          {/* The price bounds are one control in two halves, so they travel
              together — left loose they split across a wrap and read as two
              unrelated fields. */}
          <FormField id="mkt-min" label="Price" error={priceError} className="!mb-0">
            <span className="flex w-full gap-2">
              <PlainInput id="mkt-min" name="min" type="text" defaultValue={filters.min ?? ""} placeholder="Min $" inputMode="decimal" autoComplete="off" className="min-w-0 max-w-none flex-1" aria-label="Minimum price" aria-invalid={fields.errors.min ? true : undefined} aria-describedby={fields.errors.min ? "mkt-min-err" : undefined} />
              <PlainInput name="max" type="text" defaultValue={filters.max ?? ""} placeholder="Max $" inputMode="decimal" autoComplete="off" className="min-w-0 max-w-none flex-1" aria-label="Maximum price" aria-invalid={fields.errors.max ? true : undefined} aria-describedby={fields.errors.max ? "mkt-min-err" : undefined} />
            </span>
          </FormField>
          {showFitToggle && (
            <Checkbox
              look="pill"
              name="fit"
              value="1"
              defaultChecked={filters.fit === "1"}
              label={fitCarLabel ? `Potential matches for ${fitCarLabel}` : "Potential matches for my garage"}
            />
          )}
      </FinderRefineSheet>
    </Form>
  );
}
