import { Button, HiddenField } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/HiddenField", component: HiddenField } satisfies ExampleMeta;

export const Default: Example = {
  name: "Sends the listing's id with the form; nothing shows",
  render: () => (
    <form action={() => {}} className="flex items-center gap-3">
      <HiddenField name="listing_id" value={LISTINGS.exhaust.id} />
      <Button type="submit" variant="ghost">
        Save
      </Button>
    </form>
  ),
};
