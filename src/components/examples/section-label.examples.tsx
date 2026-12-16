import { SectionLabel } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/SectionLabel", component: SectionLabel } satisfies ExampleMeta;

export const Default: Example = {
  name: "A label naming a value",
  render: () => (
    <div className="grid gap-1">
      <SectionLabel>Ships from</SectionLabel>
      <p>Portland, OR</p>
    </div>
  ),
};

export const Heading: Example = {
  name: "A heading over a section",
  render: () => (
    <div className="grid gap-2">
      <SectionLabel variant="heading">Shipping</SectionLabel>
      <p>Shipped by the seller from Portland, OR. $45.00 to most of the US.</p>
    </div>
  ),
};

export const Attention: Example = {
  name: "Something waiting on the member",
  render: () => <SectionLabel variant="attention">2 offers waiting on you</SectionLabel>,
};

export const Legend: Example = {
  name: "As a fieldset legend",
  render: () => (
    <fieldset className="grid gap-2">
      <SectionLabel as="legend" variant="heading">
        Which car is it for?
      </SectionLabel>
      <p>2019 Volkswagen Golf R</p>
    </fieldset>
  ),
};

export const LongName: Example = {
  name: "A long car name",
  render: () => (
    <div className="max-w-[320px]">
      <SectionLabel variant="heading">{`Parts that fit the ${LONG_CAR_NAME}`}</SectionLabel>
    </div>
  ),
};
