import { FormSection, TextArea, TextField } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FormSection", component: FormSection } satisfies ExampleMeta;

export const Default: Example = {
  name: "A numbered step",
  render: () => (
    <FormSection step={1} title="The part" hint="Name it the way a buyer would search.">
      <TextField id="ex-formsection-title" label="Title" placeholder="Volk Racing TE37 18x9.5 +38" />
      <TextField id="ex-formsection-price" label="Price" prefix="$" inputMode="decimal" placeholder="0.00" />
    </FormSection>
  ),
};

export const Unnumbered: Example = {
  name: "No number",
  render: () => (
    <FormSection title="Shipping" hint="Buyers see this before they pay.">
      <TextField id="ex-formsection-from" label="Ships from" defaultValue="Portland, OR" />
    </FormSection>
  ),
};

export const LongTitle: Example = {
  name: "A long heading on a phone",
  render: () => (
    <div className="max-w-[360px]">
      <FormSection step={3} title={`Which car it came off: ${LONG_CAR_NAME}`} hint="Only the cars in your garage are offered.">
        <TextArea id="ex-formsection-notes" label="Fitment notes" optional placeholder="Anything a buyer should check first" />
      </FormSection>
    </div>
  ),
};
