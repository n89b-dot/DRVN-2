import { FactGrid } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/FactGrid", component: FactGrid } satisfies ExampleMeta;

export const Default: Example = {
  name: "A part's facts",
  render: () => (
    <div className="max-w-[640px]">
      <FactGrid
        label="About this part"
        facts={[
          { label: "Category", value: "Exhaust" },
          { label: "Ships from", value: "London, UK" },
          { label: "Brand", value: "Capristo" },
          { label: "Miles on this part", value: "8,000 mi" },
          { label: "Part number", value: "CAP-458-VLV" },
        ]}
      />
    </div>
  ),
};

export const Phone: Example = {
  name: "On a phone, with an empty fact left out",
  render: () => (
    <div className="max-w-[358px]">
      <FactGrid
        label="About this part"
        facts={[
          { label: "Category", value: "Exhaust" },
          { label: "Ships from", value: "London, UK" },
          { label: "Brand", value: null },
        ]}
      />
    </div>
  ),
};

export const Figures: Example = {
  name: "Sums side by side (figures)",
  render: () => (
    <FactGrid
      figures
      label="Where it all stands"
      facts={[
        { label: "Clearing", value: "$8,325.00" },
        { label: "Available", value: "$0.00" },
        { label: "On hold", value: "$576.00" },
        { label: "Paid out", value: "$7,830.00" },
      ]}
    />
  ),
};
