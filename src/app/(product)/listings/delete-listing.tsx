"use client";

import { useActionState } from "react";
import { unstable_rethrow } from "next/navigation";

import { buttonClass, ConfirmDialog, ResultNote } from "@/components/ui";

import { deleteListing, withdrawListing } from "../sell/actions";

/**
 * Edit a listing's remove block's one button, behind the shared confirm. A
 * listing with offers is withdrawn, never deleted (N77, Neil's ruling): its
 * live offers end, the buyers are told, and the record is kept. One nobody
 * has made an offer on can be deleted for good. If the database finds an
 * offer the page didn't know of, the button becomes Withdraw. Reserved and
 * sold listings belong to their order and draw no block.
 */
export function DeleteListing({
  listingId,
  hasOffers = false,
  draft = false,
}: {
  listingId: string;
  /** Known to have offers (live or past): Withdraw straight away. */
  hasOffers?: boolean;
  /** A draft: "Delete this draft". */
  draft?: boolean;
}) {
  const [state, formAction, pending] = useActionState(async (previous: Parameters<typeof deleteListing>[0], data: FormData) => {
    try {
      return await deleteListing(previous, data);
    } catch (error) {
      unstable_rethrow(error);
      return { error: "Couldn’t confirm the change. Try again to check the same request." };
    }
  }, null);
  const [withdrawn, withdrawAction, withdrawing] = useActionState(async (previous: Parameters<typeof withdrawListing>[0], data: FormData) => {
    try {
      return await withdrawListing(previous, data);
    } catch (error) {
      unstable_rethrow(error);
      return { error: "Couldn’t confirm the change. Try again to check the same request." };
    }
  }, null);

  if (withdrawn?.ok) return <ResultNote ok={withdrawn.ok} />;

  if (hasOffers || state?.withdrawInstead) {
    return (
      <ConfirmDialog
        title="Withdraw this listing?"
        destructive
        consequences={[
          "Takes it off the market — nothing is deleted, and you can relist it",
          "Every open offer on it ends, and each buyer is told",
          "Offer and message history stays for you and the buyers",
        ]}
        confirmLabel={withdrawing ? "Withdrawing…" : "Withdraw it"}
        cancelLabel="Keep it listed"
        formAction={withdrawAction}
        hidden={{ id: listingId }}
        pending={withdrawing}
        error={withdrawn?.error ?? (state?.withdrawInstead ? state.error : undefined)}
        triggerClassName={buttonClass("default")}
      >
        Withdraw it
      </ConfirmDialog>
    );
  }

  return (
    <ConfirmDialog
      title={draft ? "Delete this draft?" : "Delete this listing?"}
      destructive
      consequences={[
        "Removes it permanently; its photos are then deleted from DRVN's storage",
        "This can't be undone",
      ]}
      confirmLabel={pending ? "Deleting…" : "Delete permanently"}
      formAction={formAction}
      hidden={{ id: listingId }}
      pending={pending}
      error={state?.error}
      triggerClassName={buttonClass("default")}
    >
      {draft ? "Delete this draft" : "Delete this listing"}
    </ConfirmDialog>
  );
}
