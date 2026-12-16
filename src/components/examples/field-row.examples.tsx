import { FieldRow, TextField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FieldRow", component: FieldRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "Two fields side by side",
  render: () => (
    <div className="max-w-[480px]">
      <FieldRow>
        <TextField id="ex-row-city" label="City" defaultValue="Portland" />
        <TextField id="ex-row-postcode" label="Postcode" defaultValue="97201" />
      </FieldRow>
    </div>
  ),
};
