"use client";

import { Suspense, use, type ReactNode } from "react";

import { ActiveFilterChip, Button, FilterGroup, FilterPopover, Icon, OptionList, PlainSelect, SectionLabel, TextLink } from "@/components/ui";
import { returnFocusTo } from "@/components/ui/popover";
import type { ListingFilters } from "@/lib/marketplace/state";
import { conditionLabel, getCategory } from "@/lib/marketplace/taxonomy";
import { isTheme, priceWords, THEMES } from "@/lib/marketplace/ways";

import { CarMenu } from "./car-menu";
import { CategoryIndex } from "./category-index";
import { BrandChoices, ConditionChoices, PlaceChoices, PriceChoices, useOneStep, type Offered } from "./filter-choices";
import { shopCar, type GarageChoice, type PickedCar } from "./shop-car";
import { useShop, type GoTo } from "./use-shop";

/** What a filter is set to, in words; null when it isn't. */
function filterWords(shown: ListingFilters) {
  return {
    condition: shown.condition ? conditionLabel(shown.condition) : null,
    price: priceWords(shown.min, shown.max),
    brand: shown.brand ?? null,
    location: shown.location ?? null,
    way: isTheme(shown.way) ? THEMES[shown.way].label : null,
    // From an old link: there is no control for it, so a chip lets it go.
    years: shown.ymin || shown.ymax ? `Source-car year: ${shown.ymin ?? "Any"}–${shown.ymax ?? "Any"}` : null,
  };
}
const NONE = {
  condition: { condition: undefined },
  price: { min: undefined, max: undefined },
  brand: { brand: undefined },
  location: { location: undefined },
  way: { way: undefined },
  years: { ymin: undefined, ymax: undefined },
} satisfies Record<string, ListingFilters>;
type FilterKey = keyof typeof NONE;

/** Reads what the car has nothing in, and leaves every choice open until it is known. */
function Known({ empty, children }: { empty: Promise<string[]>; children: (empty: string[]) => ReactNode }) {
  return <Suspense fallback={children([])}><Reads empty={empty}>{children}</Reads></Suspense>;
}
function Reads({ empty, children }: { empty: Promise<string[]>; children: (empty: string[]) => ReactNode }) {
  return children(use(empty));
}

function EveryFilter({ shown, go, offered }: { shown: ListingFilters; go: GoTo; offered: Offered }) {
  const set = useOneStep(go);
  const section = (name: string, choices: ReactNode) => (
    <section className="grid min-w-0 gap-3" aria-label={name}>
      <SectionLabel as="h3" variant="heading">{name}</SectionLabel>
      {choices}
    </section>
  );
  return (
    <>
      {section("Condition", <ConditionChoices shown={shown} set={set} conditions={offered.conditions} />)}
      {section("Price", <PriceChoices shown={shown} set={set} />)}
      {section("Brand", <BrandChoices shown={shown} set={set} brands={offered.brands} />)}
      {section("Ships from", <PlaceChoices shown={shown} set={set} places={offered.places} />)}
    </>
  );
}

function OneStep({ go, children }: { go: GoTo; children: (set: (changes: ListingFilters) => void) => ReactNode }) {
  return children(useOneStep(go));
}

/**
 * Everything that narrows the Marketplace's list (M-3). Wide, one row of
 * pills held under the top bar: the car, Part type (Category, with none
 * open), Condition, Brand, Price and Ships from, each opening its choices
 * under it and naming what was chosen; then Clear, and Save search and the
 * sort at the row's end. On a phone: the car's own pill; then Filters (every
 * filter, in one sheet), Part type and the sort, a row that never changes;
 * then what was chosen, as chips.
 *
 * A choice applies as it is pressed. One set of choices is drawn once, in a
 * panel or in the sheet (FilterPopover).
 */
export function ShopControls({
  filters,
  garage,
  owned,
  picked,
  signedIn,
  offered,
  empty,
  save,
}: {
  filters: ListingFilters;
  garage: GarageChoice[];
  /** Every car in the garage, the ones not in the catalogue too. */
  owned: number;
  /** What the address's car is called, when it is in the catalogue. */
  picked: PickedCar | null;
  signedIn: boolean;
  offered: Offered;
  /** Categories and part types with nothing for the car. */
  empty: Promise<string[]>;
  /** Save search. */
  save?: ReactNode;
}) {
  const { shown, pending, go, hrefFor } = useShop(filters);
  const category = shown.category ? getCategory(shown.category) : undefined;
  const type = category?.subcategories.find((sub) => sub.slug === shown.subcategory);
  // A car just taken from the picker is named once the page has looked it
  // up; until then the pill keeps the one it had.
  const known = !shown.vehicle || shown.vehicle === filters.vehicle || garage.some((mine) => mine.vehicle === shown.vehicle);
  const car = shopCar(known ? shown : filters, garage, picked);
  const words = filterWords(shown);
  const set = (Object.keys(NONE) as FilterKey[]).filter((key) => words[key]);
  const clear = (to: ListingFilters, label: string) => ({ href: hrefFor(to), label, onClear: () => go(to) });
  /** All of it off but the category, the car and the search, which have controls of their own. */
  const none: ListingFilters = Object.assign({}, ...Object.values(NONE));
  const off: ListingFilters = { ...none, subcategory: undefined };

  const carPill = (phone: boolean) => (
    <FilterPopover
      name="Select your car"
      label="Shopping for"
      width="l"
      icon={phone ? <Icon name="garage" className="h-5 w-5 shrink-0" /> : undefined}
      value={car ? (phone && car.small ? <><span className="shop__ym">{car.small}</span> {car.big}</> : car.name) : undefined}
      valueLabel={car?.name}
      valueFor="Car"
      clear={car ? clear({ vehicle: undefined, vyear: undefined, fit: undefined }, "Clear the car") : undefined}
    >
      {({ close, sheet }) => (
        <CarMenu shown={shown} garage={garage} owned={owned} picked={picked} signedIn={signedIn} phone={sheet} onChoose={(to) => { close(); go(to); }} />
      )}
    </FilterPopover>
  );

  /** Goes, and leaves the focus on the pill of this name: what was pressed won't be there. */
  const goTo = (pill: string, changes: ListingFilters) => { returnFocusTo(pill); go(changes); };
  /** Part type inside a category; the categories themselves with none open. */
  const typePill = (phone: boolean) =>
    category ? (
      <FilterPopover
        name="Part type"
        width="s"
        value={phone ? undefined : type?.label}
        chosen={Boolean(type)}
        clear={type && !phone ? clear({ subcategory: undefined }, "Clear part type") : undefined}
      >
        {({ close }) => (
          <Known empty={empty}>
            {(none) => (
              <OptionList
                label="Part type"
                options={[{ value: "", label: `All ${category.label}` }, ...category.subcategories.map((sub) => ({ value: sub.slug, label: sub.label, unavailable: none.includes(`${category.slug}/${sub.slug}`) }))]}
                value={type?.slug ?? ""}
                onChoose={(subcategory) => { close(); go({ subcategory: subcategory || undefined }); }}
              />
            )}
          </Known>
        )}
      </FilterPopover>
    ) : (
      <FilterPopover name="Category" label="Categories" width="wide" across=".shop__bar">
        {({ close, sheet }) => (
          <Known empty={empty}>
            {(none) => <CategoryIndex shown={shown} empty={none} phone={sheet} hrefFor={hrefFor} onChoose={(to) => { close(); goTo("Part type", to); }} />}
          </Known>
        )}
      </FilterPopover>
    );

  const sort = (className?: string) => (
    <PlainSelect value={shown.sort ?? "newest"} className={`sortsel ${className ?? ""}`} aria-label="Sort results" onChange={(event) => go({ sort: event.currentTarget.value })}>
      {/* Words, not arrows. */}
      <option value="newest">Newest</option>
      <option value="price_asc">Price: low to high</option>
      <option value="price_desc">Price: high to low</option>
    </PlainSelect>
  );
  // A chip or Clear is gone once pressed: the focus goes to the pill that
  // opens those filters, or to the row's first filter on a wide screen.
  const typeName = category ? "Part type" : "Categories";
  const chip = (key: FilterKey, pill: string) => (
    <ActiveFilterChip key={key} href={hrefFor(NONE[key])} label={`Remove filter: ${words[key]}`} onClear={() => goTo(pill, NONE[key])}>
      {words[key]}
    </ActiveFilterChip>
  );
  const clearAll = (pill: string) => (type || set.length > 0) && <TextLink press onClick={() => goTo(pill, off)}>Clear</TextLink>;

  return (
    <>
      {pending && <span role="status" className="sr-only">Updating parts…</span>}

      <div className="shop__bar" role="group" aria-label="Shop">
        <div className="shop__pills">
          {carPill(false)}
          {typePill(false)}
          <FilterPopover name="Condition" value={words.condition} clear={words.condition ? clear(NONE.condition, "Clear condition") : undefined}>
            {() => <OneStep go={go}>{(change) => <ConditionChoices shown={shown} set={change} conditions={offered.conditions} />}</OneStep>}
          </FilterPopover>
          <FilterPopover name="Brand" width="s" value={words.brand} clear={words.brand ? clear(NONE.brand, "Clear brand") : undefined}>
            {({ close }) => <BrandChoices shown={shown} set={(to) => { close(); go(to); }} brands={offered.brands} />}
          </FilterPopover>
          <FilterPopover name="Price" value={words.price} clear={words.price ? clear(NONE.price, "Clear price") : undefined}>
            {() => <OneStep go={go}>{(change) => <PriceChoices shown={shown} set={change} />}</OneStep>}
          </FilterPopover>
          <FilterPopover name="Ships from" width="s" value={words.location} clear={words.location ? clear(NONE.location, "Clear ships from") : undefined}>
            {({ close }) => <PlaceChoices shown={shown} set={(to) => { close(); go(to); }} places={offered.places} />}
          </FilterPopover>
          {set.filter((key) => key === "way" || key === "years").map((key) => chip(key, typeName))}
          {clearAll(typeName)}
        </div>
        <div className="shop__end">
          {save}
          {sort()}
        </div>
      </div>

      <div className="shop__phone">
        <div className="shop__car">{carPill(true)}</div>
        <FilterGroup sticky ariaLabel="Shop" className="filters--tools !my-0">
          <FilterPopover
            name="Filters"
            chosen={set.length > 0}
            chevron={false}
            icon={<Icon name="filter" className="h-5 w-5 shrink-0" />}
            footer={({ close }) => (
              <>
                <Button variant="quiet" onClick={() => go(none)}>Reset</Button>
                <Button variant="live" onClick={close}>Show parts</Button>
              </>
            )}
          >
            {() => <EveryFilter shown={shown} go={go} offered={offered} />}
          </FilterPopover>
          {typePill(true)}
          {sort("ml-auto")}
        </FilterGroup>
        {(type || set.length > 0) && (
          <div className="shop__chips filterchips" role="group" aria-label="Active filters">
            {type && (
              <ActiveFilterChip href={hrefFor({ subcategory: undefined })} label={`Remove filter: ${type.label}`} onClear={() => goTo(typeName, { subcategory: undefined })}>
                {type.label}
              </ActiveFilterChip>
            )}
            {set.map((key) => chip(key, "Filters"))}
            {clearAll("Filters")}
          </div>
        )}
      </div>
    </>
  );
}
