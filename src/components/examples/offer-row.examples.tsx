import { OfferRow, StatusChip } from "@/components/commerce";

import { LISTINGS, MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/OfferRow", component: OfferRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "An open offer waiting on you, led by its amount against asking",
  render: () => (
    <div className="max-w-[420px]">
      <OfferRow
        href="#offer"
        photo={LISTINGS.exhaust.cover_url}
        title={LISTINGS.exhaust.title}
        leadCents={170000}
        askingCents={LISTINGS.exhaust.price_cents}
        flag="Needs you"
        meta={`${MEMBERS.kaito.name} offered · 12 Dec`}
        status={<StatusChip status="open" />}
      />
    </div>
  ),
};

export const CounterLive: Example = {
  name: "A counter standing: the row leads with it and says the buyer's offer smaller",
  render: () => (
    <div className="max-w-[420px]">
      <OfferRow
        href="#offer"
        photo={LISTINGS.wheels.cover_url}
        title={LISTINGS.wheels.title}
        leadCents={250000}
        offeredCents={230000}
        askingCents={LISTINGS.wheels.price_cents}
        meta={`To ${MEMBERS.marisol.name} · Dec 11`}
        status={<StatusChip status="countered" />}
      />
    </div>
  ),
};
