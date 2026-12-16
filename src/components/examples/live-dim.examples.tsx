import { LiveDim } from "@/components/livesheet";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/LiveDim", component: LiveDim } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every variant: measured, live and blank",
  render: () => (
    <div className="grid max-w-[360px] gap-4">
      <LiveDim label="On the marketplace" value="7 live · 12 total" />
      <LiveDim label="Oldest offer lapses in" value="2:14:09" live />
      <LiveDim label="Nothing measured yet" value="—" blank />
    </div>
  ),
};

export const LabelOnly: Example = {
  name: "A label with no value",
  render: () => (
    <div className="max-w-[360px]">
      <LiveDim label="Paid out 2 days after delivery" />
    </div>
  ),
};

export const LongValue: Example = {
  name: "A long value on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <LiveDim label="Came off" value="2019 Alfa Romeo Giulia Quadrifoglio" />
    </div>
  ),
};
