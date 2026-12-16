import { SellingNav } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/** In the app the plate stands down on desktop where the rail lists the same five; here it always shows. On a phone
 *  (a window 640px or narrower) the five are chips. */
export default { title: "Moving around/SellingNav", component: SellingNav } satisfies ExampleMeta;

export const Default: Example = {
  name: "On Offers: no count, what waits is said on the page",
  render: () => <SellingNav current="offers" />,
};

export const Selling: Example = {
  name: "On Selling",
  render: () => <SellingNav current="selling" />,
};

export const Narrow: Example = {
  name: "On Payouts in a narrow column: the row scrolls to Payouts",
  render: () => (
    <div className="max-w-[358px]">
      <SellingNav current="payouts" />
    </div>
  ),
};
