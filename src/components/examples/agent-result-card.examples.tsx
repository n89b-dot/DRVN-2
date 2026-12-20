import { AgentResultCard } from "@/components/commerce";
import { Button, DataRow } from "@/components/ui";

import { LISTINGS, LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/AgentResultCard", component: AgentResultCard } satisfies ExampleMeta;

export const Default: Example = {
  name: "A listing it looked up, and one with no photo",
  render: () => (
    <div className="grid max-w-[460px] gap-3">
      <AgentResultCard
        eyebrow="Listing"
        title={LISTINGS.exhaust.title}
        meta="$1,895.00"
        image={{ src: LISTINGS.exhaust.cover_url, alt: LISTINGS.exhaust.title }}
        href="#listing-exhaust"
      />
      <AgentResultCard
        eyebrow={`Came off your ${LONG_CAR_NAME}`}
        title={LISTINGS.intake.title}
        meta="List it: fitment from your car; you add condition and photos"
        href="#listing-intake"
      />
    </div>
  ),
};

export const Confirm: Example = {
  name: "A confirm card, with what it saves",
  render: () => (
    <div className="max-w-[460px]">
      <AgentResultCard
        eyebrow="Update your build"
        title="KW V3 coilovers"
        meta="Add to your 2019 Volkswagen Golf R; mark the factory dampers removed"
        image={{ alt: "KW V3 coilovers" }}
        href="#edit"
        details={
          <DataRow
            label="Link goes to"
            value="www.kwsuspensions.com"
            note={<span className="break-all">https://www.kwsuspensions.com/en/products/v3-coilovers</span>}
          />
        }
        action={
          <div className="flex gap-2">
            <Button variant="live" onClick={() => {}}>
              Confirm
            </Button>
            <Button variant="ghost" onClick={() => {}}>
              Edit
            </Button>
          </div>
        }
      />
    </div>
  ),
};
