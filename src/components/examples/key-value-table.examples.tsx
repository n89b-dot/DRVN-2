import { KeyValueTable } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/KeyValueTable", component: KeyValueTable } satisfies ExampleMeta;

export const Default: Example = {
  name: "Wheels and tires",
  render: () => (
    <div className="max-w-[480px]">
      <KeyValueTable
        rows={[
          { label: "Wheels", value: "Volk Racing TE37 18x9.5 +38" },
          { label: "Tires", value: "Michelin Pilot Sport 4S 265/35R18" },
          { label: "Bolt pattern", value: "5x112" },
          { label: "Centre bore", value: "57.1 mm" },
        ]}
      />
    </div>
  ),
};

export const LongValues: Example = {
  name: "Long values on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <KeyValueTable
        rows={[
          { label: "Came off", value: LONG_CAR_NAME },
          { label: "Part number", value: "50547345 / 50547346, left and right" },
          { label: "Condition", value: "Used, light scuffs on the lower edge" },
        ]}
      />
    </div>
  ),
};
