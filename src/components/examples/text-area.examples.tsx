import { TextArea } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/TextArea", component: TextArea } satisfies ExampleMeta;

export const Default: Example = {
  name: "Empty",
  render: () => (
    <TextArea id="ex-textarea-empty" name="description" label="About this part" placeholder="Mileage, wear, what comes with it" />
  ),
};

export const Filled: Example = {
  name: "Filled, with a hint",
  render: () => (
    <TextArea
      id="ex-textarea-filled"
      name="description"
      label="About this part"
      defaultValue={LONG_NOTE}
      hint="Say how it came off the car and anything missing."
    />
  ),
};

export const WithError: Example = {
  name: "With an error",
  render: () => (
    <TextArea
      id="ex-textarea-error"
      name="question"
      label="Ask the seller"
      defaultValue=""
      error="Write a question before sending."
    />
  ),
};

export const Disabled: Example = {
  name: "Optional and disabled",
  render: () => (
    <TextArea
      id="ex-textarea-disabled"
      name="note"
      label="Note to the buyer"
      optional
      disabled
      rows={2}
      defaultValue="Packed in the original box."
    />
  ),
};
