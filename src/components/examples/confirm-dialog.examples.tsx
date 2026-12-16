import { ConfirmDialog } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/ConfirmDialog", component: ConfirmDialog } satisfies ExampleMeta;

/** Confirming changes nothing here: every onConfirm is a no-op. */
const nothing = () => {};

export const Default: Example = {
  name: "Cancel an order",
  render: () => (
    <ConfirmDialog
      title="Cancel this order?"
      consequences={[
        "Marisol Reyes is refunded $2,600.00 in full.",
        "The TE37 wheels go back on sale.",
        "This can't be undone.",
      ]}
      confirmLabel="Cancel the order"
      destructive
      onConfirm={nothing}
    >
      Cancel order
    </ConfirmDialog>
  ),
};

export const TypedGate: Example = {
  name: "Type the car's name to confirm",
  render: () => (
    <ConfirmDialog
      title="Remove this car from your garage?"
      consequences={[
        "Its photos and fitment notes are deleted.",
        "Parts you listed off it stay for sale.",
        "This can't be undone.",
      ]}
      confirmLabel="Remove the car"
      destructive
      confirmText={LONG_CAR_NAME}
      onConfirm={nothing}
    >
      Remove car
    </ConfirmDialog>
  ),
};

export const WithError: Example = {
  name: "Not destructive, with an error",
  render: () => (
    <ConfirmDialog
      title="Mark the exhaust as sold?"
      consequences="It comes off the Marketplace. You can list it again from Selling."
      confirmLabel="Mark as sold"
      cancelLabel="Not yet"
      error="Couldn't update the listing. Nothing has changed."
      onConfirm={nothing}
    >
      Mark as sold
    </ConfirmDialog>
  ),
};

export const Busy: Example = {
  name: "Working",
  render: () => (
    <ConfirmDialog
      title="Delete this listing?"
      consequences={["The Recaro seats come off the Marketplace.", "Saved copies show it as removed."]}
      confirmLabel="Delete listing"
      destructive
      pending
      onConfirm={nothing}
    >
      Delete listing
    </ConfirmDialog>
  ),
};
