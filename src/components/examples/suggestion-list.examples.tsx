import { SuggestionList, TextField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/SuggestionList", component: SuggestionList } satisfies ExampleMeta;

export const Default: Example = {
  name: "A brand field that suggests the brands already listed",
  render: () => (
    <div className="max-w-[320px]">
      <TextField id="example-brand" label="Brand" optional placeholder="e.g. Öhlins" list="example-brands" />
      <SuggestionList id="example-brands" options={["Akrapovič", "BBS", "Brembo", "KW", "Öhlins", "Recaro"]} />
    </div>
  ),
};
