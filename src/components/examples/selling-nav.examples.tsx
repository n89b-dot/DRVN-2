import { SellingNav } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/** In the app the plate stands down on desktop where the rail lists the same five; here it always shows. */
export default { title: "Moving around/SellingNav", component: SellingNav } satisfies ExampleMeta;

export const Default: Example = {
  name: "On Offers, 2 offers waiting",
  render: () => <SellingNav current="offers" offersCount={2} />,
};

export const Selling: Example = {
  name: "On Selling, nothing waiting",
  render: () => <SellingNav current="selling" />,
};

export const Phone: Example = {
  name: "On Payouts on a phone, more than 9 offers waiting: the row scrolls to Payouts",
  render: () => (
    <div className="max-w-[358px]">
      <SellingNav current="payouts" offersCount={12} />
    </div>
  ),
};
