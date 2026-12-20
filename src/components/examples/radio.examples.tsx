import { Radio } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/Radio", component: Radio } satisfies ExampleMeta;

export const Default: Example = {
  name: "One of a few",
  render: () => (
    <fieldset className="grid gap-1">
      <legend className="mb-2">How the buyer gets it</legend>
      <Radio name="ex-radio-delivery" value="ship" label="Shipped by the seller" defaultChecked />
      <Radio name="ex-radio-delivery" value="pickup" label="Local pickup in Portland, OR" />
      <Radio name="ex-radio-delivery" value="either" label="Either, the buyer chooses" />
    </fieldset>
  ),
};

export const Disabled: Example = {
  name: "One choice disabled",
  render: () => (
    <fieldset className="grid gap-1">
      <legend className="mb-2">Condition</legend>
      <Radio name="ex-radio-condition" value="used" label="Used" defaultChecked />
      <Radio name="ex-radio-condition" value="refurbished" label="Refurbished" />
      <Radio name="ex-radio-condition" value="new" label="New, still boxed (needs a photo of the box)" disabled />
    </fieldset>
  ),
};
