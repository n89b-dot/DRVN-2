import { FormPage, PageHead, TextField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Page frame/FormPage",
  component: FormPage,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "Listing a part",
  render: () => (
    <FormPage>
      <PageHead eyebrow="List a part" title="What are you selling?" />
      <TextField id="ex-formpage-title" name="title" label="Title" placeholder="Volk Racing TE37 18x9.5 +38" />
    </FormPage>
  ),
};

export const Narrow: Example = {
  name: "Narrow: one question",
  render: () => (
    <FormPage width="narrow">
      <PageHead eyebrow="Import" title="Paste the link to your listing" />
      <TextField id="ex-formpage-url" name="url" label="Link" placeholder="https://" />
    </FormPage>
  ),
};
