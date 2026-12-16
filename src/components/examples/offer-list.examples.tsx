import { OfferList, OfferRow, StatusChip } from "@/components/commerce";

import { LISTINGS, MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/OfferList", component: OfferList } satisfies ExampleMeta;

export const Default: Example = {
  name: "The list beside an open offer: the open one black, a long title and no photo",
  render: () => (
    <div className="max-w-[420px]">
      <OfferList label="Offers">
        <OfferRow
          key="open"
          href="#open"
          active
          photo={LISTINGS.exhaust.cover_url}
          title={LISTINGS.exhaust.title}
          leadCents={170000}
          askingCents={LISTINGS.exhaust.price_cents}
          meta={`${MEMBERS.kaito.name} offered · Today`}
          status={<StatusChip status="open" />}
        />
        <OfferRow
          key="long"
          href="#long"
          title={LISTINGS.intake.title}
          leadCents={60000}
          askingCents={LISTINGS.intake.price_cents}
          meta={`${MEMBERS.tommy.name} offered · 24 Sep`}
          status={<StatusChip status="expired" />}
        />
      </OfferList>
    </div>
  ),
};
