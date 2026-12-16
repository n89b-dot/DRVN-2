import { VehicleCard, VehicleList } from "@/components/ui";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/VehicleList", component: VehicleList } satisfies ExampleMeta;

export const Default: Example = {
  name: "Three cars: two across when there is room, the third wrapping under them",
  render: () => (
    <VehicleList label="Cars">
      <VehicleCard vehicle={CARS.golfR} detail="Cusco · HKS · Apexi" detailMore={3} meta="3 parts off it for sale" />
      <VehicleCard vehicle={CARS.giulia} detail="Nothing listed on it yet" />
      <VehicleCard vehicle={CARS.mr2} detail="Tein · Bride" meta="1 part off it for sale" />
    </VehicleList>
  ),
};

export const One: Example = {
  name: "One car takes about half a wide page, not all of it",
  render: () => (
    <VehicleList>
      <VehicleCard vehicle={CARS.golfR} detail="Cusco · HKS · Apexi" detailMore={3} meta="3 parts off it for sale" />
    </VehicleList>
  ),
};
