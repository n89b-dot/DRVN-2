"use client";
import { useActionState } from "react";
import { Button, HiddenField, ResultNote } from "@/components/ui";
import { removeFromCart } from "./cart-actions";
import type { CommerceState } from "./action-types";

export function CartRemoveButton({
  listingId,
  label = "Remove",
  pendingLabel = "Removing…",
}: {
  listingId: string;
  /** Walk-through issue 2: "Let it go" on a part the buyer's own checkout holds. */
  label?: string;
  pendingLabel?: string;
}) {
  const [state, action, pending] = useActionState<CommerceState, FormData>(async (_previous, data) => {
    try { return await removeFromCart(data); }
    catch { return { error: "Couldn't confirm removal. Try again." }; }
  }, {});
  return <div>
    <form action={action}>
      <HiddenField name="listing_id" value={listingId} />
      <Button type="submit" variant="quiet" loading={pending} pendingLabel={pendingLabel}>{label}</Button>
    </form>
    <ResultNote error={state.error} />
  </div>;
}
