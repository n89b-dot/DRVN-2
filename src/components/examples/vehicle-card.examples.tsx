import { FitLine } from "@/components/commerce";
import { VehicleCard, VehicleList } from "@/components/ui";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/VehicleCard", component: VehicleCard } satisfies ExampleMeta;

export const Default: Example = {
  name: "A profile's cars: a photo, what is on it and the parts off it, and the long name with no photo",
  render: () => (
    <div className="max-w-[880px]">
      <VehicleList label="Cars">
        <VehicleCard vehicle={CARS.golfR} detail="Cusco · HKS · Apexi" detailMore={3} meta="3 parts off it for sale" />
        <VehicleCard vehicle={CARS.giulia} detail="Nothing listed on it yet" />
      </VehicleList>
    </div>
  ),
};

export const Phone: Example = {
  name: "On a phone",
  render: () => (
    <div className="max-w-[360px]">
      <VehicleList label="Cars">
        <VehicleCard vehicle={CARS.mr2} detail="Tein · Bride" meta="1 part off it for sale" />
        <VehicleCard vehicle={CARS.giulia} />
      </VehicleList>
    </div>
  ),
};

export const Source: Example = {
  name: "The car a part came off, with the part's fit line",
  render: () => (
    <div className="grid max-w-[400px] gap-3">
      <VehicleCard
        form="source"
        label="Came off this car"
        vehicle={CARS.golfR}
        meta="The seller's car"
        href="/cars/golf-r"
        after={<FitLine fit={{ text: "Fits your 2022 BMW M4 Competition", stated: true }} />}
      />
      <VehicleCard form="source" label="Came off this car" vehicle={CARS.giulia} meta="A member's car with a long name" href="/cars/giulia" />
    </div>
  ),
};
