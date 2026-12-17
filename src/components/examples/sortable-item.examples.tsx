"use client";

import { useState } from "react";

import { Media, SortableGrid, SortableItem } from "@/components/ui";

import { CARS, LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/SortableItem", component: SortableItem } satisfies ExampleMeta;

const CAR_ROWS = [
  { id: CARS.golfR.id, name: "2019 Volkswagen Golf R", photo: CARS.golfR.cover_image_url },
  { id: CARS.mr2.id, name: "1991 Toyota MR2 Turbo", photo: CARS.mr2.cover_image_url },
  { id: CARS.giulia.id, name: LONG_CAR_NAME, photo: undefined },
];

/** Each item is one draggable cell; the order lives in local state only. */
function ReorderCars() {
  const [ids, setIds] = useState(CAR_ROWS.map((car) => car.id));
  const byId = new Map(CAR_ROWS.map((car) => [car.id, car]));
  return (
    <div className="grid max-w-[360px] gap-3">
      <p>Drag a car to change the order of your garage.</p>
      <SortableGrid ids={ids} onReorder={setIds} className="grid gap-2">
        {ids.map((id, index) => {
          const car = byId.get(id)!;
          return (
            <SortableItem key={id} id={id} label={`${car.name}, position ${index + 1}`} className="flex items-center gap-3">
              <Media src={car.photo} alt={car.name} role="row" className="h-12 w-16 shrink-0 rounded-field" />
              <span className="min-w-0">{car.name}</span>
            </SortableItem>
          );
        })}
      </SortableGrid>
    </div>
  );
}

export const Default: Example = {
  name: "Cars as rows, the long name with no photo",
  render: () => <ReorderCars />,
};
