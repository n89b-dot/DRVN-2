import { RowMeta, RowTitle } from "@/components/ui";

import { LISTINGS, LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/RowTitle", component: RowTitle } satisfies ExampleMeta;

export const Default: Example = {
  name: "The name line of a row, over its detail",
  render: () => (
    <div className="max-w-[480px]">
      <RowTitle>{LISTINGS.wheels.title}</RowTitle>
      <RowMeta>Delivered 14 Dec</RowMeta>
    </div>
  ),
};

export const Linked: Example = {
  name: "A link to the thing, with a long name on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <RowTitle href={`/listings/${LISTINGS.exhaust.id}`}>
        {LISTINGS.exhaust.title} off a {LONG_CAR_NAME}
      </RowTitle>
      <RowMeta>$1,895.00 · Portland, OR</RowMeta>
    </div>
  ),
};
