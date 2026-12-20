import { ActiveFilterChip } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/ActiveFilterChip", component: ActiveFilterChip } satisfies ExampleMeta;

export const Default: Example = {
  name: "The filters applied to a search, each one removable",
  render: () => (
    <div className="flex flex-wrap gap-2">
      <ActiveFilterChip href="#no-condition" label="Clear condition filter">
        Used
      </ActiveFilterChip>
      <ActiveFilterChip href="#no-price" label="Clear price filter">
        Under $2,000.00
      </ActiveFilterChip>
      <ActiveFilterChip href="#no-category" label="Clear category filter">
        Exhaust
      </ActiveFilterChip>
    </div>
  ),
};

export const LongCarName: Example = {
  name: "A long car name on a phone",
  render: () => (
    <div className="flex max-w-[320px] flex-wrap gap-2">
      <ActiveFilterChip href="#no-car" label="Clear car filter">
        {LONG_CAR_NAME}
      </ActiveFilterChip>
    </div>
  ),
};
