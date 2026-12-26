"use client";

import { useState } from "react";

import { CarBand, type CarBandChoice } from "@/components/commerce";
import type { VehicleSummary } from "@/components/ui/vehicle-card";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/CarBand", component: CarBand } satisfies ExampleMeta;

function Band({ cars, start }: { cars: VehicleSummary[]; start: CarBandChoice }) {
  const [chosen, setChosen] = useState<CarBandChoice>(start);
  return <CarBand cars={cars} chosen={chosen} hrefFor={(choice) => `#${choice}`} onChoose={setChosen} />;
}

export const Default: Example = {
  name: "My cars chosen: the cars open under the tabs. Slide along the ticks to go through the tabs",
  render: () => <Band cars={[CARS.golfR, CARS.mr2]} start={`car:${CARS.golfR.slug}`} />,
};

export const LongName: Example = {
  name: "A long name chosen: it is never cut, and the row scrolls",
  render: () => <Band cars={[CARS.golfR, CARS.giulia, CARS.mr2]} start={`car:${CARS.giulia.slug}`} />,
};

export const AllParts: Example = {
  name: "All parts chosen: the cars are closed",
  render: () => <Band cars={[CARS.golfR, CARS.mr2]} start="all" />,
};

export const OneCar: Example = {
  name: "One car: the tab says My car",
  render: () => <Band cars={[CARS.golfR]} start={`car:${CARS.golfR.slug}`} />,
};

export const NoCars: Example = {
  name: "No cars: All parts and Following only",
  render: () => <Band cars={[]} start="following" />,
};
