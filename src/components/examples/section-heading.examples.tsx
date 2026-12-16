import { SectionHeading } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/SectionHeading", component: SectionHeading } satisfies ExampleMeta;

export const Default: Example = {
  name: "A section label inside a sheet",
  render: () => (
    <div>
      <SectionHeading>Shipping</SectionHeading>
      <p>Shipped by the seller from Portland, OR. $45.00 to most of the US.</p>
    </div>
  ),
};

export const LongName: Example = {
  name: "A long car name",
  render: () => (
    <div className="max-w-[320px]">
      <SectionHeading>{`More from the ${LONG_CAR_NAME}`}</SectionHeading>
    </div>
  ),
};
