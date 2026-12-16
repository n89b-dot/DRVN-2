import { VehicleCard } from "@/components/ui";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/VehicleCard", component: VehicleCard } satisfies ExampleMeta;

export const Default: Example = {
  name: "A car with a photo, and the long name with no photo",
  render: () => (
    <div className="grid max-w-[560px] gap-3">
      <VehicleCard vehicle={CARS.golfR} meta="12 parts listed" href="/marketplace" />
      <VehicleCard vehicle={CARS.giulia} meta="No parts listed yet" href="/marketplace" />
    </div>
  ),
};

export const Phone: Example = {
  name: "On a phone, with no meta line",
  render: () => (
    <div className="grid max-w-[360px] gap-3">
      <VehicleCard vehicle={CARS.mr2} />
      <VehicleCard vehicle={CARS.giulia} />
    </div>
  ),
};
