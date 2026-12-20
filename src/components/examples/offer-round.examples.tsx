import { OfferRound } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/OfferRound", component: OfferRound } satisfies ExampleMeta;

export const Default: Example = {
  name: "Seller's view: your agent countered by your rules",
  render: () => (
    <ol className="grid max-w-[560px] gap-2">
      <OfferRound who="Buyer made an offer" amount="$1,700.00" when="10 Dec, 19:31" />
      <OfferRound
        who="Your agent countered"
        amount="$1,800.00"
        when="Dec 11, 8:15 AM"
        viaAgent
        reason="Countered at $1,800.00, the lowest price you set for this part."
      />
      <OfferRound who="Buyer accepted" when="Dec 11, 9:40 AM" />
    </ol>
  ),
};

export const BuyerView: Example = {
  name: "Buyer's view: no reason shown for the other side's agent",
  render: () => (
    <ol className="grid max-w-[560px] gap-2">
      <OfferRound who="You made an offer" amount="$1,700.00" when="10 Dec, 19:31" />
      <OfferRound who="Seller's agent countered" amount="$1,800.00" when="Dec 11, 8:15 AM" viaAgent />
      <OfferRound who="You accepted" when="Dec 11, 9:40 AM" />
    </ol>
  ),
};
