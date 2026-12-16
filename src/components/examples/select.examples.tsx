import { Select } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/Select", component: Select } satisfies ExampleMeta;

function ConditionOptions() {
  return (
    <>
      <option value="">Any condition</option>
      <option value="new">New</option>
      <option value="used">Used</option>
      <option value="refurbished">Refurbished</option>
      <option value="for_parts">For parts or repair</option>
    </>
  );
}

export const Default: Example = {
  name: "Nothing chosen",
  render: () => (
    <Select id="ex-select-empty" name="condition" label="Condition" defaultValue="">
      <ConditionOptions />
    </Select>
  ),
};

export const Filled: Example = {
  name: "Chosen, with a hint",
  render: () => (
    <Select
      id="ex-select-filled"
      name="condition"
      label="Condition"
      defaultValue="used"
      hint="Used means it came off a car and works as it should."
    >
      <ConditionOptions />
    </Select>
  ),
};

export const WithError: Example = {
  name: "With an error",
  render: () => (
    <Select id="ex-select-error" name="condition" label="Condition" defaultValue="" error="Choose the part's condition.">
      <ConditionOptions />
    </Select>
  ),
};

export const Disabled: Example = {
  name: "Optional and disabled",
  render: () => (
    <Select id="ex-select-disabled" name="sort" label="Sort" optional disabled defaultValue="newest">
      <option value="newest">Newest first</option>
      <option value="price_asc">Price, low to high</option>
    </Select>
  ),
};
