import { PlainSelect } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/PlainSelect", component: PlainSelect } satisfies ExampleMeta;

export const Default: Example = {
  name: "Named with aria-label",
  render: () => (
    <PlainSelect aria-label="Group" name="group" defaultValue="Exhaust">
      <option>Engine</option>
      <option>Exhaust</option>
      <option>Wheels</option>
    </PlainSelect>
  ),
};
