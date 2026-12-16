import { Disclosure } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/Disclosure", component: Disclosure } satisfies ExampleMeta;

export const Default: Example = {
  name: "Closed",
  render: () => (
    <Disclosure summary="Shipping it yourself instead?">
      <p className="mt-2">Pack the part, buy a label from any carrier, and add the tracking number here.</p>
    </Disclosure>
  ),
};

export const Open: Example = {
  name: "Open",
  render: () => (
    <Disclosure summary="What counts as a fit?" open>
      <p className="mt-2">
        A part fits when the seller listed your car&apos;s year, make and model on it. We never guess beyond that.
      </p>
    </Disclosure>
  ),
};
