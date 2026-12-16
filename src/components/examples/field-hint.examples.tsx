import { FieldHint, PlainInput } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FieldHint", component: FieldHint } satisfies ExampleMeta;

export const Default: Example = {
  name: "Tied to its control",
  render: () => (
    <div className="grid max-w-[360px] gap-1">
      <PlainInput aria-label="VIN" aria-describedby="ex-hint-vin" placeholder="WVWZZZAUZLW000000" />
      <FieldHint id="ex-hint-vin">17 characters, on the windscreen or the door pillar.</FieldHint>
    </div>
  ),
};
