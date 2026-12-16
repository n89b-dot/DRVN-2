import { ActionFooter, Button } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/ActionFooter", component: ActionFooter } satisfies ExampleMeta;

export const Default: Example = {
  name: "Saved, with a quiet action on the left",
  render: () => (
    <ActionFooter
      aux={<Button variant="quiet">Add a line manually</Button>}
      status={{ kind: "ok", message: "Shipping saved" }}
    >
      <Button variant="live">Save shipping</Button>
    </ActionFooter>
  ),
};

export const Failed: Example = {
  name: "The save failed",
  render: () => (
    <ActionFooter status={{ kind: "error", message: "The price must be at least $1.00." }}>
      <Button variant="live">Save the listing</Button>
    </ActionFooter>
  ),
};

export const Busy: Example = {
  name: "Saving, no status yet",
  render: () => (
    <ActionFooter>
      <Button variant="live" loading pendingLabel="Saving…">
        Save preferences
      </Button>
    </ActionFooter>
  ),
};
