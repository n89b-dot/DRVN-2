"use client";

import { useRef, useState } from "react";

import { dayIn } from "@/lib/format";
import {
  Badge,
  Button,
  ConfirmDialog,
  Disclosure,
  FieldError,
  FieldHint,
  HiddenField,
  PlainInput,
  TextArea,
  TextField,
  TextLink,
  useFieldErrors,
} from "@/components/ui";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";
import {
  cancelReturn,
  confirmReturnReceived,
  createReturnLabel,
  markReturnShipped,
  proposeReturn,
  reportReturnProblem,
  type ReturnState,
} from "@/features/commerce/return-actions";
import {
  approveShopReturn,
  rejectShopReturn,
  requestShopReturn,
} from "@/features/commerce/shop-actions";
import { formatPrice } from "@/lib/payments/fee";

/** Return/RMA controls on the order sheet (0055). Pure UI — every rule is
 *  re-checked server-side and in the database's transition guard. */

function Result({ state }: { state: ReturnState }) {
  if (!state.error && !state.ok) return null;
  return state.error ? (
    <FieldError aria-live="polite">
      {state.error}
    </FieldError>
  ) : (
    <Badge as="p" tone="ok" role="status" aria-live="polite">
      {state.ok}
    </Badge>
  );
}

/** Seller, inside an open dispute: authorize return-for-refund (§25). */
export function ProposeReturnForm({
  orderId,
  items,
}: {
  orderId: string;
  items: { id: string; title: string; priceCents: number }[];
}) {
  const [state, action, pending] = useRecoverableAction<ReturnState>(proposeReturn);
  if (state.ok) return <Result state={state} />;

  return (
    <form onSubmit={(event) => { event.preventDefault(); void action(new FormData(event.currentTarget)); }} className="grid gap-2">
      <HiddenField name="order_id" value={orderId} />
      {items.length > 1 && (
        <fieldset className="grid gap-1 border-0 p-0">
          <FieldHint as="legend" className="mb-1">What&apos;s coming back?</FieldHint>
          {items.map((item) => (
            <label key={item.id} className="flex items-center gap-2 text-label">
              <PlainInput type="checkbox" name="item_id" value={item.id} defaultChecked />
              <span className="min-w-0 truncate">
                {item.title} — {formatPrice(item.priceCents)}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <FieldHint>
        The buyer ships it back (label on you); the refund only moves once you
        have the part again — never before.
      </FieldHint>
      <Button type="submit" loading={pending} pendingLabel="Setting up…">
        Ask for the item back, then refund
      </Button>
      <Result state={state} />
    </form>
  );
}

/** Buyer, return awaiting shipment: DRVN label + manual tracking + withdraw. */
export function ReturnShippingPanel({
  returnId,
  sellerPaysPostage,
}: {
  returnId: string;
  sellerPaysPostage: boolean;
}) {
  const [labelState, labelAction, labelPending] = useRecoverableAction<ReturnState>(createReturnLabel);
  const [shipState, shipAction, shipPending] = useRecoverableAction<ReturnState>(markReturnShipped);
  const [cancelState, cancelAction, cancelPending] = useRecoverableAction<ReturnState>(cancelReturn);

  return (
    <div className="grid gap-4">
      {sellerPaysPostage && (
        <form onSubmit={(event) => { event.preventDefault(); void labelAction(new FormData(event.currentTarget)); }} className="grid gap-2">
          <HiddenField name="return_id" value={returnId} />
          <Button type="submit" variant="live" loading={labelPending} pendingLabel="Preparing…">
            Get a prepaid return label
          </Button>
          {labelState.labelUrl && (
            <TextLink href={labelState.labelUrl} external>
              Print the return label →
            </TextLink>
          )}
          <Result state={labelState} />
        </form>
      )}

      <form onSubmit={(event) => { event.preventDefault(); void shipAction(new FormData(event.currentTarget)); }} className="grid gap-2">
        <HiddenField name="return_id" value={returnId} />
        {!labelState.labelUrl && (
          <div className="grid gap-2 sm:grid-cols-2">
            <TextField
              id={`ret-carrier-${returnId}`}
              label="Carrier"
              name="carrier"
              placeholder="USPS"
              className="!max-w-none"
              fieldClassName="!mb-0"
              error={shipState.fieldErrors?.carrier}
            />
            <TextField
              id={`ret-tracking-${returnId}`}
              label="Tracking number"
              name="tracking_number"
              className="!max-w-none"
              fieldClassName="!mb-0"
              error={shipState.fieldErrors?.tracking_number}
            />
          </div>
        )}
        <Button type="submit" loading={shipPending} pendingLabel="Saving…">
          {labelState.labelUrl ? "I've shipped it" : "Add tracking — it's shipped"}
        </Button>
        <Result state={shipState} />
      </form>

      <form onSubmit={(event) => { event.preventDefault(); void cancelAction(new FormData(event.currentTarget)); }}>
        <HiddenField name="return_id" value={returnId} />
        <TextLink type="submit" disabled={cancelPending}>
          {cancelPending ? "Withdrawing…" : "Changed your mind? Withdraw the return"}
        </TextLink>
        <Result state={cancelState} />
      </form>
    </div>
  );
}

/** Seller, return delivered/in transit: confirm or contest (§27/§29).
 *  Confirming refunds the buyer at once, so it asks first (DESIGN.md,
 *  "Dialogs and sheets"). */
export function ReturnInspectionPanel({
  returnId,
  buyerName,
  refundCents,
}: {
  returnId: string;
  /** Who the refund goes to, for the question. */
  buyerName: string;
  /** What confirming refunds: the agreed refund less any return postage
   *  taken from it. Null or nothing when there is no refund to send:
   *  completing the return then sends none (returns.ts), and the question
   *  says so. */
  refundCents: number | null;
}) {
  const [confirmState, confirmAction, confirmPending] = useRecoverableAction<ReturnState>(confirmReturnReceived);
  const [problemState, problemAction, problemPending] = useRecoverableAction<ReturnState>(reportReturnProblem);
  // The server's own sentence, under the field before the round trip.
  const problemFields = useFieldErrors({ words: { note: "Describe what's wrong with what came back." } });
  const [asking, setAsking] = useState(false);
  const confirmForm = useRef<HTMLFormElement>(null);
  const amount = refundCents ? formatPrice(refundCents) : null;

  return (
    <div className="grid gap-4">
      <form ref={confirmForm} onSubmit={(event) => { event.preventDefault(); void confirmAction(new FormData(event.currentTarget)); }} className="grid gap-2">
        <HiddenField name="return_id" value={returnId} />
        <Button variant="live" loading={confirmPending} pendingLabel="Confirming…" onClick={() => setAsking(true)}>
          It&apos;s back and as expected — refund the buyer
        </Button>
        <Result state={confirmState} />
        {/* The yes closes the question and sends the form, as the button did. */}
        <ConfirmDialog
          open={asking}
          onOpenChange={setAsking}
          title={amount ? `Refund ${buyerName} ${amount}?` : "Confirm the part is back?"}
          consequences={[
            "Says the part is back with you and as expected",
            amount
              ? `Sends ${amount} back to ${buyerName}, and can't be undone`
              : "Closes the return with no refund sent, and can't be undone",
          ]}
          confirmLabel={amount ? `Refund ${amount}` : "Confirm it's back"}
          cancelLabel="Not now"
          onConfirm={() => {
            setAsking(false);
            confirmForm.current?.requestSubmit();
          }}
        />
      </form>

      <Disclosure summary="Wrong item, damaged, or not what you sent?">
        <form {...problemFields.form} onSubmit={(event) => { event.preventDefault(); if (problemFields.refuses(event)) return; void problemAction(new FormData(event.currentTarget)); }} className="mt-3 grid gap-2">
          <HiddenField name="return_id" value={returnId} />
          <TextArea
            id={`ret-problem-${returnId}`}
            label="What's wrong with what came back"
            name="note"
            rows={3}
            required
            error={problemFields.errors.note}
            className="!max-w-none"
            fieldClassName="!mb-0"
            hint="Add photos to the dispute evidence above too — DRVN reviews before any refund moves."
          />
          <Button type="submit" loading={problemPending} pendingLabel="Flagging…">
            Flag it for DRVN review
          </Button>
          <Result state={problemState} />
        </form>
      </Disclosure>
    </div>
  );
}

/** Buyer, delivered order under a frozen shop policy (§24B): open a
 *  preference return. Postage is on the buyer; original shipping stays. */
export function RequestShopReturnForm({
  orderId,
  windowDays,
  deadline,
  zone,
}: {
  orderId: string;
  windowDays: number;
  deadline: string;
  /** The reader's zone, from the page: the server and the browser draw the same day. */
  zone: string | null;
}) {
  const [state, action, pending] = useRecoverableAction<ReturnState>(requestShopReturn);
  if (state.ok) return <Result state={state} />;

  return (
    <form onSubmit={(event) => { event.preventDefault(); void action(new FormData(event.currentTarget)); }} className="grid gap-2">
      <HiddenField name="order_id" value={orderId} />
      <FieldHint>
        This shop takes change-of-mind returns for {windowDays} days after
        delivery — until {dayIn(deadline, zone)}. You pay the
        return postage; the item price comes back once it&apos;s received.
      </FieldHint>
      <TextField
        id={`shop-return-reason-${orderId}`}
        label="Why it's coming back"
        optional
        name="reason"
        className="!max-w-none"
        fieldClassName="!mb-0"
      />
      <Button type="submit" loading={pending} pendingLabel="Requesting…">
        Request a return
      </Button>
      <Result state={state} />
    </form>
  );
}

/** Shop, a requested preference return: approve or decline (§24B). */
export function ShopReturnApprovalPanel({ returnId }: { returnId: string }) {
  const [approveState, approveAction, approvePending] = useRecoverableAction<ReturnState>(approveShopReturn);
  const [rejectState, rejectAction, rejectPending] = useRecoverableAction<ReturnState>(rejectShopReturn);

  return (
    <div className="grid gap-3">
      <form onSubmit={(event) => { event.preventDefault(); void approveAction(new FormData(event.currentTarget)); }} className="grid gap-2">
        <HiddenField name="return_id" value={returnId} />
        <Button type="submit" variant="live" loading={approvePending} pendingLabel="Approving…">
          Approve the return
        </Button>
        <Result state={approveState} />
      </form>
      <form onSubmit={(event) => { event.preventDefault(); void rejectAction(new FormData(event.currentTarget)); }}>
        <HiddenField name="return_id" value={returnId} />
        <TextLink type="submit" disabled={rejectPending}>
          {rejectPending ? "Declining…" : "Decline this request"}
        </TextLink>
        <Result state={rejectState} />
      </form>
    </div>
  );
}
