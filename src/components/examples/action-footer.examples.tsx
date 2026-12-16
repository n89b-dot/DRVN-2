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

export const Floating: Example = {
  name: "Floating, at the foot of a long form",
  render: () => (
    <ActionFooter
      floating
      label="Publish listing"
      aux="Draft, not public yet"
      auxLine="Free to list. 10% when it sells. Paid two days after delivery."
    >
      <Button>Save draft</Button>
      <Button variant="live">Publish</Button>
    </ActionFooter>
  ),
};

export const FloatingBlocked: Example = {
  name: "Floating, with publishing held back",
  render: () => (
    <ActionFooter
      floating
      label="Publish listing"
      aux="Payouts needed to publish"
      auxLine="Publish is off until payouts are set up. Save draft keeps your work."
      status={{ kind: "error", message: "Couldn’t confirm the save. Your draft is still here; try again." }}
    >
      <Button>Save draft</Button>
      <Button variant="live" aria-disabled>
        Publish
      </Button>
    </ActionFooter>
  ),
};
