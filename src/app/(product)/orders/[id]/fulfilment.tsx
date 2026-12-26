"use client";

import { useId, useState } from "react";

import { buttonClass, ConfirmDialog, FieldRow, TextField, useFieldErrors } from "@/components/ui";
import {
  markReceived,
  markShipped,
  type CommerceState,
} from "@/features/commerce/actions";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";

/** Seller dispatch. Tracking is required for posted goods — without it the
 *  buyer has no visibility, which is the entire point of the step. */
export function DispatchForm({
  orderId,
  isCollection,
  quiet = false,
}: {
  orderId: string;
  isCollection: boolean;
  /** Grey: the order's black button is elsewhere (a label to print first,
   *  or a refund to offer in a dispute). */
  quiet?: boolean;
}) {
  const [state, action, pending] = useRecoverableAction<CommerceState>(markShipped);
  const uid = useId();
  const [carrier, setCarrier] = useState("");
  const [tracking, setTracking] = useState("");
  // Each said under its own field, in the words a return's tracking uses.
  const fields = useFieldErrors({
    words: { carrier: "Enter the carrier.", tracking_number: "Enter the tracking number." },
  });
  const label = isCollection ? "Mark ready for collection" : "Mark dispatched";

  return (
    <div className="grid gap-2">
      <ConfirmDialog
        title={isCollection ? "Mark ready for collection?" : "Mark this order as dispatched?"}
        consequences={[
          "Buyer will be notified",
          isCollection
            ? "Let them know when and where to collect it"
            : "Add tracking so delivery can be confirmed",
        ]}
        confirmLabel={pending ? "Saving…" : label}
        cancelLabel="Not now"
        onSubmit={action}
        hidden={{ order_id: orderId }}
        pending={pending}
        error={state.error}
        triggerClassName={buttonClass(quiet ? "default" : "live")}
        validation={fields.form}
        fields={
          !isCollection && (
            <FieldRow className="mt-3">
              <TextField
                id={`${uid}-carrier`}
                label="Carrier"
                name="carrier"
                value={carrier}
                onChange={(event) => setCarrier(event.target.value)}
                disabled={pending}
                required
                error={fields.errors.carrier}
                className="!max-w-none"
                placeholder="USPS, UPS, FedEx…"
              />
              <TextField
                id={`${uid}-tracking`}
                label="Tracking number"
                name="tracking_number"
                value={tracking}
                onChange={(event) => setTracking(event.target.value)}
                disabled={pending}
                required
                error={fields.errors.tracking_number}
                className="!max-w-none"
              />
            </FieldRow>
          )
        }
      >
        {label}
      </ConfirmDialog>
    </div>
  );
}

/** Mark as received. Black on the order, where it is the next thing; grey
 *  (`quiet`) in a list, which can hold several. */
export function ReceivedButton({ orderId, quiet = false }: { orderId: string; quiet?: boolean }) {
  const [state, action, pending] = useRecoverableAction<CommerceState>(markReceived);

  return (
    <div className="grid gap-2">
      <ConfirmDialog
        title="Mark this order as received?"
        consequences={[
          "Confirms the item arrived as purchased",
          "Tells DRVN to pay the seller",
          "Limits later dispute options — report problems first if something's wrong",
        ]}
        confirmLabel={pending ? "Confirming…" : "Mark as received"}
        cancelLabel="Not now"
        onSubmit={action}
        hidden={{ order_id: orderId }}
        pending={pending}
        error={state.error}
        triggerClassName={buttonClass(quiet ? "default" : "live")}
      >
        Mark as received
      </ConfirmDialog>
    </div>
  );
}

