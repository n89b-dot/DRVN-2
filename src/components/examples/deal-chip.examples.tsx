import { DealChip } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/DealChip", component: DealChip } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every tone",
  render: () => (
    <div className="flex flex-col items-start gap-2">
      <DealChip side="selling" title="Recaro Pole Position seats" label="Ship it" tone="move" />
      <DealChip side="buying" title="Akrapovič exhaust" label="On its way" tone="ok" />
      <DealChip side="buying" title="Volk Racing TE37 18x9.5" label="Offer expired" />
    </div>
  ),
};

export const LongTitle: Example = {
  name: "A long part name on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <DealChip
        side="selling"
        title="Genuine Alfa Romeo carbon fibre intake housing, 2019 Alfa Romeo Giulia Quadrifoglio"
        label="Offer from Tommy"
        tone="move"
      />
    </div>
  ),
};

export const Plain: Example = {
  name: "Plain: as words on an inbox row's line, with +1 for a second deal",
  render: () => (
    <div className="flex max-w-[320px] flex-col items-start gap-2">
      <DealChip plain side="selling" title="Recaro Pole Position seats" label="Ship it" tone="move" more={1} />
      <DealChip plain side="buying" title="Akrapovič exhaust" label="On its way" tone="ok" />
    </div>
  ),
};
