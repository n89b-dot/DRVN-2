import { FormSection, FormSectionNav, TextField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FormSectionNav", component: FormSectionNav } satisfies ExampleMeta;

const SECTIONS = [
  { id: "ex-secnav-photos", label: "Photos", done: true },
  { id: "ex-secnav-part", label: "The part", done: true },
  { id: "ex-secnav-source", label: "Where it came from", done: false },
  { id: "ex-secnav-fitment", label: "Fitment", done: false },
  { id: "ex-secnav-price", label: "Price, shipping & location", done: false },
];

export const Default: Example = {
  name: "Two sections done, over the form",
  render: () => (
    <div className="grid gap-3">
      <FormSectionNav sections={SECTIONS} />
      <FormSection id="ex-secnav-photos" step={1} title="Photos">
        <TextField id="ex-secnav-photo-alt" label="Describe photo 1" optional defaultValue="Both calipers, dust boots intact" />
      </FormSection>
      <FormSection id="ex-secnav-part" step={2} title="The part" hint="What you're releasing.">
        <TextField id="ex-secnav-title" label="Title" defaultValue="Brembo GT 6-piston front kit" />
      </FormSection>
    </div>
  ),
};

export const NothingDone: Example = {
  name: "A new form: nothing done yet",
  render: () => <FormSectionNav sections={SECTIONS.map((section) => ({ ...section, done: false }))} />,
};

export const Phone: Example = {
  name: "On a phone, scrolling sideways",
  render: () => (
    <div className="max-w-[360px]">
      <FormSectionNav sections={SECTIONS} />
    </div>
  ),
};
