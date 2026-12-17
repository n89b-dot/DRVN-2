"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BottomSheet, Button, FilterButton, FilterGroup, Select, TextField } from "@/components/ui";
import { marketplaceHref, type ListingFilters } from "@/lib/marketplace/state";
import type { VehicleFilterSelection } from "@/lib/vehicles/catalog";
import { VehicleFilterField } from "./vehicle-filter-field";

export type GarageChoice = { label: string; vehicle: string; year: string; isMain?: boolean };

/**
 * M-1 / contract 9: the main car is **offered**, never applied.
 *
 * It would be easy to default the filter to somebody's main car and call it
 * helpful. It isn't: a marketplace that silently hides most of its stock the
 * moment you sign in is a marketplace that looks empty, and the visitor has
 * no idea why. So the main car is the first one-tap choice and nothing else.
 * An explicit or URL-supplied vehicle always wins, and a cleared filter stays
 * cleared — clearing is an answer, not an absence.
 */
export function VehicleControl({ filters, selection, garage }: { filters: ListingFilters; selection: VehicleFilterSelection | null; garage: GarageChoice[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draftKey, setDraftKey] = useState(0);
  const [pending, startTransition] = useTransition();
  function close() { setOpen(false); setDraftKey(key => key + 1); }
  // First in the list, and the one the shortcut offers. `garage` already
  // arrives main-car-first (lib/cars/order.ts), so this is the same answer
  // every other surface gives — the newest car when no main car is set.
  const mainCar = garage.find(car => car.isMain) ?? garage[0] ?? null;
  const vehicleName = selection ? `${filters.vyear ? `${filters.vyear} ` : ""}${selection.label}` : "";
  function choose(vehicle?: string, vyear?: string) {
    startTransition(() => router.push(marketplaceHref(filters, { vehicle, vyear, fit: undefined, page: undefined })));
    close();
  }
  return (
    <FilterGroup
      // A vehicle the catalogue no longer has is said in the question's
      // place: the scrolling row hides a label on a phone, never this.
      question={selection ? undefined : filters.vehicle ? "Vehicle unavailable: choose another or clear it" : "Shopping for a vehicle?"}
      ariaLabel="Vehicle"
      // One row below 640px that scrolls sideways, as the chips' row does.
      scroll
      className="!mb-6 !mt-0"
    >
      {pending && <span role="status" className="sr-only">Updating parts…</span>}
      {/* Chosen, the vehicle is a black pill that opens the picker again. */}
      {selection ? (
        <FilterButton selected aria-label={`Change vehicle, now ${vehicleName}`} onClick={() => setOpen(true)}>
          {vehicleName}
        </FilterButton>
      ) : null}
      {/* One tap to the car you actually mean. Offered only while no vehicle
          is in play at all: once the shopper has chosen one, or cleared the
          filter on purpose, this button would be arguing with them. */}
      {!filters.vehicle && mainCar && (
        <FilterButton onClick={() => choose(mainCar.vehicle, mainCar.year)}>Parts for my {mainCar.label}</FilterButton>
      )}
      {!selection && <FilterButton onClick={() => setOpen(true)}>{filters.vehicle ? "Change vehicle" : "Choose vehicle"}</FilterButton>}
      {filters.vehicle && <FilterButton onClick={() => choose()}>Clear vehicle</FilterButton>}
      <BottomSheet open={open} onClose={close} closeLabel="Cancel" label="Choose a vehicle" align="center">
        <form key={draftKey} className="grid gap-4" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          choose(String(data.get("vehicle") ?? ""), String(data.get("vyear") ?? ""));
        }}>
          <h2 className="text-section">Choose a vehicle</h2>
          <p className="text-body text-ink-3">See seller-stated matches and parts from similar builds. Always confirm compatibility before buying.</p>
          {garage.length > 0 && <Select id="vehicle-garage" label="Your garage" fieldClassName="!mb-0" className="w-full max-w-none" defaultValue="" onChange={event => {
            const car = garage[Number(event.currentTarget.value)];
            if (car) choose(car.vehicle, car.year);
          }}><option value="" disabled>Choose one of your cars</option>{garage.map((car, index) => <option key={`${car.vehicle}-${index}`} value={index}>{car.label}</option>)}</Select>}
          <VehicleFilterField initial={selection} />
          <TextField id="vehicle-year" label="Vehicle year" optional fieldClassName="!mb-0" className="w-full max-w-none" name="vyear" type="number" min="1900" max={new Date().getFullYear() + 1} defaultValue={filters.vyear ?? ""} placeholder="Year not known" />
          <Button type="submit" variant="live">Use vehicle</Button>
        </form>
      </BottomSheet>
    </FilterGroup>
  );
}
