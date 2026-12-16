import { FieldSuccess } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FieldSuccess", component: FieldSuccess } satisfies ExampleMeta;

export const Default: Example = {
  name: "After a save",
  render: () => <FieldSuccess>Saved. Buyers see the new price now.</FieldSuccess>,
};
