import { FormSection, TextField, ValidationSummary } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/ValidationSummary", component: ValidationSummary } satisfies ExampleMeta;

export const Default: Example = {
  name: "Two fields to fix, above the form",
  render: () => (
    <div className="grid gap-3">
      <ValidationSummary
        entries={[
          { anchor: "ex-vs-title", label: "Title", message: "Give the part a name." },
          { anchor: "ex-vs-price", label: "Price", message: "The price must be at least $1.00." },
        ]}
      />
      <FormSection step={1} title="The part" hint="Name it the way a buyer would search.">
        <TextField id="ex-vs-title" label="Title" defaultValue="" error="Give the part a name." />
        <TextField id="ex-vs-price" label="Price" prefix="$" defaultValue="0.00" error="The price must be at least $1.00." />
      </FormSection>
    </div>
  ),
};

export const OneEntry: Example = {
  name: "One field, its own heading",
  render: () => (
    <ValidationSummary
      title="This part can't list yet:"
      entries={[{ anchor: "ex-vs-photos", label: "Photos", message: "Add at least one photo of the part itself." }]}
    />
  ),
};
