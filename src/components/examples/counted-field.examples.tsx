import { CountedField } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/CountedField", component: CountedField } satisfies ExampleMeta;

export const Default: Example = {
  name: "Empty",
  render: () => (
    <CountedField id="ex-counted-empty" name="display_name" label="Display name" max={80} placeholder="Kaito Nakamura" />
  ),
};

export const Filled: Example = {
  name: "Filled, with a hint",
  render: () => (
    <CountedField
      id="ex-counted-filled"
      name="title"
      label="Title"
      max={120}
      defaultValue="Akrapovič Slip-On Line titanium exhaust"
      hint="Name it the way a buyer would search."
    />
  ),
};

export const Textarea: Example = {
  name: "A longer note",
  render: () => (
    <CountedField id="ex-counted-note" name="note" label="About this part" max={500} textarea defaultValue={LONG_NOTE} />
  ),
};
