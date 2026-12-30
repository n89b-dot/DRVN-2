"use client";

import { useState } from "react";

import { CarPicker, type CarChoice } from "@/components/commerce";
import { HiddenField } from "@/components/ui";

/**
 * Which car to see parts for: the one car picker, carried in the search form
 * around it as one hidden `vehicle` ("<makeId>" or "<makeId>-<modelId>") and
 * a `vyear`. A make alone is a filter, so the models start with "Any
 * Volkswagen". A car that is not listed can't be searched for, so typing one
 * is not offered here. Nothing here submits by itself: the form's own button
 * does.
 */
export function VehicleFilterField({
  initial,
  initialYear,
  askYear = false,
  startOpen = false,
}: {
  /** The address's car, resolved by the server, so its name is there before
   *  the list loads. */
  initial: { makeId: number; modelId: number | null; make: string; model: string | null } | null;
  /** The address's `vyear`. */
  initialYear?: string;
  /** Draws a year beside the car. Without it only a year typed with the car
   *  ("2013 genesis coupe") goes along. */
  askYear?: boolean;
  /** The list of makes is open from the start, where choosing a car is the
   *  one thing there is to do (a phone's sheet, with no garage). */
  startOpen?: boolean;
}) {
  const [car, setCar] = useState<CarChoice | null>(initial ? { listed: true, ...initial } : null);
  const [year, setYear] = useState<number | null>(Number(initialYear) || null);
  const vehicle = car?.listed ? (car.modelId ? `${car.makeId}-${car.modelId}` : String(car.makeId)) : "";

  return (
    <>
      <HiddenField name="vehicle" value={vehicle} disabled={!vehicle} />
      {askYear ? null : <HiddenField name="vyear" value={year ?? ""} disabled={!vehicle || !year} />}
      <CarPicker
        id="catalog-vehicle"
        value={car}
        anyModel
        startOpen={startOpen}
        className="!mb-0"
        year={askYear ? { kind: "one", value: year, onChange: setYear, name: "vyear" } : undefined}
        onChange={(next, typedYear) => {
          setCar(next);
          if (askYear) return;
          // Another make is another car; its model keeps the year typed with it.
          const same = next?.listed && car?.listed && next.makeId === car.makeId;
          if (typedYear !== null || !same) setYear(typedYear);
        }}
      />
    </>
  );
}
