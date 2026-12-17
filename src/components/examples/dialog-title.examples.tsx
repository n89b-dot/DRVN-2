import { DialogPanel, DialogTitle, FieldHint } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/DialogTitle", component: DialogTitle } satisfies ExampleMeta;

export const Default: Example = {
  name: "Title over its hint",
  render: () => (
    <DialogPanel>
      <DialogTitle>Block Sam Buyer?</DialogTitle>
      <FieldHint className="mt-1">They won&apos;t be told. Messages about an order you share still go through.</FieldHint>
    </DialogPanel>
  ),
};
