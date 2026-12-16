import { Button, DangerPanel } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/DangerPanel", component: DangerPanel } satisfies ExampleMeta;

export const Default: Example = {
  name: "Deleting a car",
  render: () => (
    <DangerPanel label="Delete this car — irreversible" action={<Button variant="destructive">Delete this car</Button>}>
      Removes the {LONG_CAR_NAME}, its photos, mods and updates. Parts already sold keep their record.
    </DangerPanel>
  ),
};
