import { Badge, Stepper } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/Stepper", component: Stepper } satisfies ExampleMeta;

export const Default: Example = {
  name: "Checkout: shipping done, on payment",
  render: () => (
    <Stepper
      label="Checkout progress"
      steps={[
        { label: "Shipping", state: "done", end: <Badge tone="ok">Done</Badge> },
        { label: "Payment", state: "now" },
      ]}
    />
  ),
};

export const WithDescriptions: Example = {
  name: "Importing a listing, with a line under each step",
  render: () => (
    <Stepper
      label="Import progress"
      steps={[
        { label: "Read the listing", desc: "Title, price and 6 photos found.", state: "done" },
        { label: "Copy the photos", desc: "4 of 6 copied.", state: "now" },
        { label: "Check the details", desc: "You confirm the part and its condition.", state: "todo" },
      ]}
    />
  ),
};

export const NotStarted: Example = {
  name: "Nothing done yet",
  render: () => (
    <Stepper
      label="Checkout progress"
      steps={[
        { label: "Shipping", state: "now" },
        { label: "Payment", state: "todo" },
      ]}
    />
  ),
};
