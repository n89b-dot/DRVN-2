"use client";

import { useRef, useState, type FormEvent } from "react";

import { FieldError, FilterButton, FilterGroup, OptionList, PlainInput, Pressable } from "@/components/ui";
import { MOST_CENTS, type ListingFilters } from "@/lib/marketplace/state";
import { CONDITIONS } from "@/lib/marketplace/taxonomy";
import { PRICE_RANGES } from "@/lib/marketplace/ways";
import { readCents, whyNotMoney } from "@/lib/money";

import type { GoTo } from "./use-shop";

/** What the filters can offer: only what a part for sale has. */
export type Offered = {
  brands: readonly string[];
  places: readonly string[];
  /** Undefined when it couldn't be read: every condition is then offered. */
  conditions?: readonly string[];
};

/** One opening of a menu is one step back in the browser: its first change
 *  adds an address and the ones after it replace that. */
export function useOneStep(go: GoTo): (changes: ListingFilters) => void {
  const changed = useRef(false);
  return (changes) => {
    go(changes, { replace: changed.current });
    changed.current = true;
  };
}

type Choices = { shown: ListingFilters; set: (changes: ListingFilters) => void };

export function ConditionChoices({ shown, set, conditions }: Choices & Pick<Offered, "conditions">) {
  return (
    <FilterGroup ariaLabel="Condition" className="!m-0">
      {CONDITIONS.filter((c) => !conditions || conditions.includes(c.value) || c.value === shown.condition).map((c) => (
        <FilterButton key={c.value} pressed={shown.condition === c.value} onClick={() => set({ condition: shown.condition === c.value ? undefined : c.value })}>
          {c.label}
        </FilterButton>
      ))}
    </FilterGroup>
  );
}

/** The four ranges, or two ends typed. A typed price is read as every typed
 *  amount is ("1,250", "$500"), and taken when the field is left or Enter is
 *  pressed; one that isn't an amount is told why. */
export function PriceChoices({ shown, set }: Choices) {
  const [typed, setTyped] = useState({ min: shown.min ?? "", max: shown.max ?? "" });
  const [was, setWas] = useState({ min: shown.min, max: shown.max });
  const [error, setError] = useState<string | null>(null);
  // Each end follows a change made elsewhere, and only that end: the other
  // may be half typed.
  if (was.min !== shown.min || was.max !== shown.max) {
    setTyped({ min: was.min !== shown.min ? (shown.min ?? "") : typed.min, max: was.max !== shown.max ? (shown.max ?? "") : typed.max });
    setWas({ min: shown.min, max: shown.max });
    setError(null);
  }
  const take = (event?: FormEvent) => {
    event?.preventDefault();
    const why = whyNotMoney(typed.min) ?? whyNotMoney(typed.max);
    const [low, high] = [readCents(typed.min), readCents(typed.max)];
    const tooHigh = Math.max(low ?? 0, high ?? 0) > MOST_CENTS ? "A price can't be that high." : null;
    const wrong = why ?? tooHigh ?? (low !== null && high !== null && low > high ? "Maximum price must be at least the minimum price." : null);
    setError(wrong);
    if (wrong) return;
    const next = { min: low === null ? undefined : String(low / 100), max: high === null ? undefined : String(high / 100) };
    if (next.min !== shown.min || next.max !== shown.max) set(next);
  };
  const end = (name: "min" | "max", label: string, placeholder: string) => (
    <PlainInput
      name={name}
      aria-label={label}
      placeholder={placeholder}
      inputMode="decimal"
      autoComplete="off"
      className="max-w-none"
      value={typed[name]}
      aria-invalid={error ? true : undefined}
      onChange={(event) => setTyped({ ...typed, [name]: event.currentTarget.value })}
      onBlur={() => take()}
    />
  );
  return (
    <div>
      <FilterGroup ariaLabel="Price" className="!m-0">
        {PRICE_RANGES.map((range) => {
          const on = range.min === shown.min && range.max === shown.max;
          return (
            <FilterButton key={range.label} pressed={on} onClick={() => set(on ? { min: undefined, max: undefined } : { min: range.min, max: range.max })}>
              {range.label}
            </FilterButton>
          );
        })}
      </FilterGroup>
      <form className="pricerange" onSubmit={take} noValidate>
        {end("min", "Minimum price", "Min $")}
        <span aria-hidden="true">to</span>
        {end("max", "Maximum price", "Max $")}
        {/* Enter takes the price: with two fields a form needs a button for it. */}
        <Pressable type="submit" className="sr-only" tabIndex={-1}>Use this price</Pressable>
      </form>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

export function BrandChoices({ shown, set, brands }: Choices & Pick<Offered, "brands">) {
  const names = shown.brand && !brands.includes(shown.brand) ? [shown.brand, ...brands] : brands;
  return (
    <OptionList
      label="Brand"
      find="Find a brand"
      options={names.map((name) => ({ value: name, label: name }))}
      value={shown.brand ?? ""}
      onChoose={(brand) => set({ brand: brand === shown.brand ? undefined : brand })}
    />
  );
}

export function PlaceChoices({ shown, set, places }: Choices & Pick<Offered, "places">) {
  const names = shown.location && !places.includes(shown.location) ? [shown.location, ...places] : places;
  return (
    <OptionList
      label="Ships from"
      options={[{ value: "", label: "Anywhere" }, ...names.map((name) => ({ value: name, label: name }))]}
      value={shown.location ?? ""}
      onChoose={(location) => set({ location: location || undefined })}
    />
  );
}
