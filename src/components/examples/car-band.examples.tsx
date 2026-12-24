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
  name: "Two cars, one chosen: ink, in colour and larger, the rest grey",
  render: () => <Band cars={[CARS.golfR, CARS.mr2]} start={`car:${CARS.golfR.slug}`} />,
};

export const LongNameNoPhoto: Example = {
  name: "A long name with no photo: two lines at most, the garage mark, and the band scrolls",
  render: () => <Band cars={[CARS.golfR, CARS.giulia, CARS.mr2]} start={`car:${CARS.giulia.slug}`} />,
};

export const AllParts: Example = {
  name: "All parts chosen",
  render: () => <Band cars={[CARS.golfR, CARS.mr2]} start="all" />,
};

export const NoCars: Example = {
  name: "No cars: All parts and Following only",
  render: () => <Band cars={[]} start="following" />,
};
