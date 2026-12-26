"use client";

import { timeSaid } from "@/lib/format";
import Image from "next/image";

import { motion } from "motion/react";

import {
  Button,
  FieldError,
  HiddenField,
  Note,
  ResultNote,
  TextField,
  UnconfirmedOutcome,
  useFieldErrors,
} from "@/components/ui";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";
import { springs, transitions } from "@/lib/motion";
import {
  markReadyForPickup,
  redeemPickup,
  showPickupPass,
  type PickupPassState,
  type PickupState,
} from "@/features/commerce/pickup-actions";

/** Local pickup handshake UI (0054): seller readies, buyer shows the pass,
 *  seller burns it at handoff.
 *
 *  A lost response keeps the page: readying notifies the buyer and the
 *  hand-off completes the order, so neither is offered again until a reload
 *  shows whether it landed. Opening a pass only mints a fresh one — that
 *  one simply says to try again. */
const READY_UNCONFIRMED = "Couldn't confirm whether the order was marked ready. Reload to check before trying again.";
const HANDOFF_UNCONFIRMED = "Couldn't confirm the hand-off. Reload to check whether the order completed before trying again.";

/** How the action went, beside its button (DESIGN.md, "Saying it worked"). */
function Feedback({ state }: { state: PickupState }) {
  return <ResultNote error={state.error} ok={state.ok} />;
}

const READY_FOR_PICKUP_NOTE =
  "Boxed and waiting? Marking it ready gives the buyer their Pickup Pass — you confirm the handoff by scanning it (or typing its code) when they arrive.";

export function ReadyForPickupButton({
  orderId,
  withNote = true,
  quiet = false,
}: {
  orderId: string;
  withNote?: boolean;
  /** Grey: the order's black button is elsewhere (a refund in a dispute). */
  quiet?: boolean;
}) {
  const [state, action, pending] = useRecoverableAction<PickupState>(
    markReadyForPickup,
    READY_UNCONFIRMED
  );
  if (state.error === READY_UNCONFIRMED) return <UnconfirmedOutcome>{READY_UNCONFIRMED}</UnconfirmedOutcome>;
  return (
    <form action={action} className="grid gap-2">
      <HiddenField name="order_id" value={orderId} />
      {withNote && <Note>{READY_FOR_PICKUP_NOTE}</Note>}
      <Button type="submit" variant={quiet ? "default" : "live"} loading={pending} pendingLabel="Marking…">
        Mark ready for pickup
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function RedeemPickupForm({
  orderId,
  initialToken,
  byCode = false,
}: {
  orderId: string;
  /** Present when the seller arrived via the scanned QR. */
  initialToken?: string;
  /** The other way in, beside a scanned pass: the buyer's code, with its own
   *  grey button, for when the scan isn't the pass in front of you. */
  byCode?: boolean;
}) {
  const [state, action, pending] = useRecoverableAction<PickupState>(redeemPickup, HANDOFF_UNCONFIRMED);
  // A typed code is six figures (spaces and dashes are dropped, as the
  // server drops them): anything else is said under the field, unsent.
  const fields = useFieldErrors({
    check: (data) =>
      initialToken || String(data.get("code") ?? "").replace(/\D/g, "").length === 6
        ? {}
        : { code: "Enter the buyer's six-digit code." },
  });
  if (state.error === HANDOFF_UNCONFIRMED) return <UnconfirmedOutcome>{HANDOFF_UNCONFIRMED}</UnconfirmedOutcome>;
  return (
    <form action={action} {...fields.form} className="grid gap-3">
      <HiddenField name="order_id" value={orderId} />
      {initialToken ? (
        <>
          <HiddenField name="token" value={initialToken} />
          <Note>
            Pass scanned — confirm the part changed hands to complete the order.
          </Note>
        </>
      ) : (
        <TextField
          id="pickup-code"
          label="Buyer's six-digit code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          maxLength={6}
          className="!max-w-none"
          fieldClassName="!mb-0"
          hint="On the buyer's Pickup Pass, under the QR."
          error={fields.errors.code}
        />
      )}
      <Button type="submit" variant={byCode ? "default" : "live"} loading={pending} pendingLabel="Confirming…">
        {byCode ? "Confirm with the code" : "Confirm handoff"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function PickupPassPanel({ orderId }: { orderId: string }) {
  const [state, action, pending] = useRecoverableAction<PickupPassState>(
    showPickupPass,
    "Couldn't open the pass just now. Try again."
  );
  return (
    <div className="grid gap-3">
      {state.qrDataUrl ? (
        // The pass settling in marks the moment it goes live — the reveal is
        // the state change (a fresh, ticking, single-use credential).
        <motion.div
          className="grid justify-items-center gap-2 text-center"
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            transition: { ...springs.spatial, opacity: transitions.standard },
          }}
        >
          {/* Data-URL QR, minted server-side; next/image can't optimize it. */}
          <Image
            src={state.qrDataUrl}
            alt="Pickup Pass QR — the seller scans this at handoff"
            width={220}
            height={220}
            unoptimized
            className="rounded-field bg-white p-2"
          />
          {state.code && (
            <p className="text-section tracking-[0.3em]" data-testid="pickup-code">{state.code}</p>
          )}
          <Note className="!mt-0">
            Show this at handoff — the seller scans the QR or types the code.
            {state.expiresAt
              ? ` Fresh for an hour (until ${timeSaid(state.expiresAt)}); reopen for a new one.`
              : ""}
          </Note>
        </motion.div>
      ) : (
        <Note>
          Your Pickup Pass proves the handoff. Open it when you&apos;re with the
          seller — each pass is single-use and lasts an hour.
        </Note>
      )}
      <form action={action}>
        <HiddenField name="order_id" value={orderId} />
        <Button type="submit" variant={state.qrDataUrl ? "default" : "live"} loading={pending} pendingLabel="Opening…">
          {state.qrDataUrl ? "Refresh the pass" : "Show pickup pass"}
        </Button>
      </form>
      {state.error && (
        <FieldError aria-live="polite">
          {state.error}
        </FieldError>
      )}
    </div>
  );
}
