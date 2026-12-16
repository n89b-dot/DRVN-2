import { RowMeta, RowTitle } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/RowMeta", component: RowMeta } satisfies ExampleMeta;

export const Default: Example = {
  name: "The detail line under a row's name",
  render: () => (
    <div className="max-w-[480px]">
      <RowTitle>{LISTINGS.intake.title}</RowTitle>
      <RowMeta>$720.00 · Newark, NJ</RowMeta>
    </div>
  ),
};

export const Tones: Example = {
  name: "A detail that needs acting on, and one that is settled",
  render: () => (
    <div className="grid max-w-[480px] gap-3">
      <div>
        <RowTitle>{LISTINGS.exhaust.title}</RowTitle>
        <RowMeta tone="attention">Ship by Thursday</RowMeta>
      </div>
      <div>
        <RowTitle>{LISTINGS.wheels.title}</RowTitle>
        <RowMeta tone="ok">Paid out</RowMeta>
      </div>
    </div>
  ),
};
