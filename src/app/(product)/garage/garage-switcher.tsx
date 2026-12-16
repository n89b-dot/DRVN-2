import type { ReactNode } from "react";

import { FilterGroup, FilterLink } from "@/components/ui";
import { carTitle } from "@/lib/vehicles/label";

import type { GarageSheet } from "./garage-data";
import { SwitcherFocus } from "./switcher-focus";

/**
 * G-1 — the switcher strip: every car, main first, plus All cars. (Add a
 * car lives in the page head, where a phone can see it; `add` remains for
 * a caller that wants it in the strip.)
 *
 * `FilterGroup scroll` + `FilterLink` rather than a new component: it is a
 * row of links that scrolls sideways on a phone, which is exactly what that
 * pair already does. Each is the car's name only, as the drawing has it.
 *
 * "All cars" is the Garage's cards (G-7), where `/garage` opens; a car's own
 * pill opens it to manage (G-8).
 */
export function GarageSwitcher({
  sheets,
  currentCarId,
  add,
}: {
  sheets: GarageSheet[];
  currentCarId?: string;
  /** The one Add vehicle control (G-1) — the real dialog trigger, mounted
   *  at the end of the strip rather than linked to from it. */
  add?: ReactNode;
}) {
  if (sheets.length === 0) return null;
  return (
    <div data-garage-switch="">
      <FilterGroup label="Cars" ariaLabel="Choose a car" stack scroll>
        <FilterLink href="/garage" selected={!currentCarId}>
          All cars
        </FilterLink>
        {sheets.map((sheet) => (
          <FilterLink
            key={sheet.id}
            href={`/garage?car=${sheet.id}`}
            selected={currentCarId === sheet.id}
          >
            {carTitle(sheet)}
          </FilterLink>
        ))}
        {add}
      </FilterGroup>
      <SwitcherFocus carId={currentCarId} />
    </div>
  );
}
