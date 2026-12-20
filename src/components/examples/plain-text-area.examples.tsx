import { PlainTextArea } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/PlainTextArea", component: PlainTextArea } satisfies ExampleMeta;

export const Default: Example = {
  name: "Named with aria-label",
  render: () => <PlainTextArea aria-label="Paste your mod list" name="paste" rows={4} defaultValue={LONG_NOTE} className="w-full" />,
};
