"use client";

import { useRef, useState } from "react";

import { Button, FilterButton, FilterGroup, FinderRefineSheet, SearchField, Select, TextField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/FinderRefineSheet", component: FinderRefineSheet } satisfies ExampleMeta;

type Applied = { condition: string; location: string };
const NONE: Applied = { condition: "", location: "" };

/**
 * A draft changes the results only on Apply. Cancel (the scrim, Escape or
 * closing the sheet) puts back the applied values; the count on the trigger
 * describes the applied values. Nothing here searches: Apply only updates the
 * line under the bar.
 */
function FinderWithApply() {
  const form = useRef<HTMLFormElement>(null);
  const [applied, setApplied] = useState<Applied>(NONE);
  // A new key after Apply closes the sheet and redraws the fields from the applied values.
  const [round, setRound] = useState(0);
  const count = (applied.condition ? 1 : 0) + (applied.location ? 1 : 0);

  return (
    <div className="grid gap-3">
      <form
        ref={form}
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setApplied({
            condition: String(data.get("condition") ?? ""),
            location: String(data.get("location") ?? "").trim(),
          });
          setRound((n) => n + 1);
        }}
      >
        <SearchField label="Search parts" name="ex-finder-q" placeholder="Search parts" className="w-full" />
        <FinderRefineSheet
          key={round}
          activeCount={count}
          onDismiss={() => form.current?.reset()}
          actions={
            <>
              <Button
                type="button"
                variant="quiet"
                onClick={() => {
                  const fields = form.current?.elements;
                  for (const name of ["condition", "location"]) {
                    const field = fields?.namedItem(name);
                    if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = "";
                  }
                }}
              >
                Reset
              </Button>
              <Button type="submit">Apply filters</Button>
            </>
          }
        >
          <Select
            id="ex-finder-condition"
            name="condition"
            label="Condition"
            defaultValue={applied.condition}
            className="w-full max-w-none"
          >
            <option value="">Any condition</option>
            <option value="new">New</option>
            <option value="used">Used</option>
          </Select>
          <TextField
            id="ex-finder-location"
            name="location"
            label="Seller location"
            placeholder="City or state"
            defaultValue={applied.location}
            className="w-full max-w-none"
          />
        </FinderRefineSheet>
      </form>
      <p role="status">
        Applied: {applied.condition || "any condition"}, {applied.location || "anywhere"}.
      </p>
    </div>
  );
}

export const Default: Example = {
  name: "Apply, or close with the × and lose the draft",
  render: () => <FinderWithApply />,
};

function FinderDone() {
  return (
    <form className="flex items-center gap-2" onSubmit={(event) => event.preventDefault()}>
      <SearchField label="Search saved parts" name="ex-finder-saved-q" placeholder="Search saved parts" className="w-full" />
      <FinderRefineSheet activeCount={1}>
        <Select id="ex-finder-saved-sort" name="sort" label="Sort" defaultValue="price_asc" className="w-full max-w-none">
          <option value="newest">Newest first</option>
          <option value="price_asc">Price, low to high</option>
          <option value="price_desc">Price, high to low</option>
        </Select>
      </FinderRefineSheet>
    </form>
  );
}

export const Done: Example = {
  name: "One filter on, the × closes it",
  render: () => <FinderDone />,
};

function FinderOwnTrigger() {
  const [open, setOpen] = useState(false);
  return (
    <form className="grid gap-3" onSubmit={(event) => event.preventDefault()}>
      <FilterGroup ariaLabel="Shop">
        <FilterButton aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          Filters
        </FilterButton>
        <FilterButton>Categories</FilterButton>
      </FilterGroup>
      <FinderRefineSheet trigger={false} open={open} onOpenChange={setOpen}>
        <Select id="ex-finder-own-condition" name="condition" label="Condition" defaultValue="" className="w-full max-w-none">
          <option value="">Any condition</option>
          <option value="used">Used</option>
        </Select>
      </FinderRefineSheet>
    </form>
  );
}

export const OwnTrigger: Example = {
  name: "The page's own Filters button opens it",
  render: () => <FinderOwnTrigger />,
};
