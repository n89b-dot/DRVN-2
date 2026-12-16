import { SheetTabs } from "@/components/ui";

import { LONG_CAR_NAME, LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

/**
 * Real tabs. Switching one writes its key into this page's address
 * (`?golf-view=…`, `?giulia-view=…`) with `history.replaceState`, as it does
 * on a car page; nothing else changes. Keys differ per example because each
 * tab and panel takes an id from its key.
 */
export default { title: "Moving around/SheetTabs", component: SheetTabs } satisfies ExampleMeta;

export const Default: Example = {
  name: "Three panels, with counts, one live",
  render: () => (
    <SheetTabs
      label="2019 Volkswagen Golf R sections"
      paramName="golf-view"
      tabs={[
        { key: "golf-overview", label: "Overview", panel: <p className="mt-4">{LONG_NOTE}</p> },
        {
          key: "golf-for-sale",
          label: "For sale",
          count: 3,
          live: true,
          panel: <p className="mt-4">Three parts from this car are for sale.</p>,
        },
        { key: "golf-sold", label: "Sold", count: 2, panel: <p className="mt-4">Two parts from this car have sold.</p> },
      ]}
    />
  ),
};

export const Phone: Example = {
  name: "Five tabs on a phone, opening on the fourth, under a long car name",
  render: () => (
    <div className="max-w-[358px]">
      <SheetTabs
        label={`${LONG_CAR_NAME} sections`}
        paramName="giulia-view"
        initialTab="giulia-fitted"
        tabs={[
          { key: "giulia-overview", label: "Overview", panel: <p className="mt-4">{LONG_CAR_NAME}, bought in 2021.</p> },
          { key: "giulia-for-sale", label: "For sale", count: 1, panel: <p className="mt-4">The carbon fibre intake housing.</p> },
          { key: "giulia-sold", label: "Sold", panel: <p className="mt-4">Nothing from this car has sold yet.</p> },
          { key: "giulia-fitted", label: "Fitted", count: 6, panel: <p className="mt-4">Six parts fitted to this car.</p> },
          { key: "giulia-photos", label: "Photos", panel: <p className="mt-4">No photos of this car yet.</p> },
        ]}
      />
    </div>
  ),
};
