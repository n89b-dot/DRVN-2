"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useMemo, useRef, useState, useTransition } from "react";

import {
  createCardSetupIntent,
  removeSavedCard,
} from "@/features/commerce/payment-methods";
import type { CommerceState } from "@/features/commerce/actions";
import { savedCardName } from "@/lib/payments/card-brand";
import type { SavedCard } from "@/lib/payments/customers";
import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogActions,
  DialogPanel,
  DialogTitle,
  FieldError,
  FieldHint,
  ObjectRow,
  ResultNote,
  RowList,
  RowMeta,
  RowTitle,
  TextLink,
  buttonClass,
} from "@/components/ui";

import { setupAlreadySaved } from "./card-setup";

/**
 * P22 — saved cards in Settings. Reference pass: Preply (concise section),
 * KAYAK (row actions), Link (wallet list). Row shape:
 * brand · •••• last4 · MM/YY · Remove. Add opens a sheet with a SetupIntent.
 */
export function PaymentMethods({ cards }: { cards: SavedCard[] }) {
  const router = useRouter();
  // Each answer carries when it came back, so the newest of a save and a
  // removal is known whichever order they finish in.
  const [removeState, removeAction, removing] = useActionState<CommerceState & { at?: number }, FormData>(
    async (prev, formData) => ({ ...(await removeSavedCard(prev, formData)), at: Date.now() }),
    {}
  );
  const [adding, setAdding] = useState(false);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  /** When a card was last saved. The later of that and the last removal is
   *  the one said. */
  const [savedAt, setSavedAt] = useState(0);
  const done = savedAt > (removeState.at ?? 0) ? "saved" : removeState.ok ? "removed" : null;
  // A transition, so a redirect the action already followed — the sign-in
  // redirect when the session has ended, for one — lands in Next's redirect
  // boundary instead of being followed a second time. The ref stops a double
  // click from starting two setups before `starting` renders.
  const [starting, startTransition] = useTransition();
  const startingRef = useRef(false);

  function startAdd() {
    if (startingRef.current) return;
    startingRef.current = true;
    setSetupError(null);
    startTransition(async () => {
      try {
        const result = await createCardSetupIntent();
        if (result.clientSecret) {
          setSetupSecret(result.clientSecret);
          setAdding(true);
        } else {
          setSetupError(result.error ?? "Couldn't start card setup.");
        }
      } catch (error) {
        unstable_rethrow(error);
        setSetupError("Couldn't start card setup. Check your connection and try again.");
      } finally {
        startingRef.current = false;
      }
    });
  }

  return (
    <div className="grid gap-3">
      {cards.length === 0 ? (
        <FieldHint>
          No saved cards. Cards you save at checkout appear here.
        </FieldHint>
      ) : (
        <RowList>
          {cards.map((card) => (
            <ObjectRow
              key={card.id}
              actions={
                // Asks first (7.2): a removed card has to be typed in again.
                <ConfirmDialog
                  title={`Remove ${savedCardName(card)}?`}
                  consequences="It comes off your saved cards. You can add it again at checkout or here."
                  confirmLabel="Remove card"
                  cancelLabel="Keep it"
                  triggerClassName={buttonClass("quiet")}
                  triggerDisabled={removing}
                  formAction={removeAction}
                  hidden={{ payment_method_id: card.id }}
                  pending={removing}
                >
                  Remove
                </ConfirmDialog>
              }
            >
              <span className="min-w-0">
                <RowTitle as="span" className="block">
                  {savedCardName(card)}
                </RowTitle>
                <RowMeta as="span" className="block truncate">
                  {card.kind === "link"
                    ? (card.email ?? "Stripe Link wallet")
                    : `Expires ${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}`}
                </RowMeta>
              </span>
            </ObjectRow>
          ))}
        </RowList>
      )}

      <TextLink onClick={startAdd} disabled={starting} className="text-left">
        {starting ? "Starting…" : "+ Add a card"}
      </TextLink>
      <FieldHint>
        Card details are held by Stripe — DRVN never sees them.
      </FieldHint>

      {setupError && (
        <FieldError aria-live="polite">
          {setupError}
        </FieldError>
      )}
      {removeState.error && (
        <FieldError aria-live="polite">
          {removeState.error}
        </FieldError>
      )}
      {/* You stay on the page, so it is said here, by the button (DESIGN.md,
          "Saying it worked"). The newest of the two is the one shown. */}
      <ResultNote ok={done === "saved" ? "Card saved" : done === "removed" ? "Card removed" : null} />

      {/* Shared Dialog primitive: dialog role, Escape, focus trap, scroll
          lock — the hand-rolled sheetwrap had none of the four. */}
      <Dialog
        open={Boolean(adding && setupSecret)}
        onClose={() => setAdding(false)}
        label="Add a card"
      >
        <DialogPanel>
          <DialogTitle>Add a card</DialogTitle>
          {setupSecret && (
            <AddCardForm
              clientSecret={setupSecret}
              onSaved={() => {
                setAdding(false);
                setSetupSecret(null);
                setSavedAt(Date.now());
                router.refresh();
              }}
            />
          )}
        </DialogPanel>
      </Dialog>
    </div>
  );
}

function AddCardForm({
  clientSecret,
  onSaved,
}: {
  clientSecret: string;
  onSaved: () => void;
}) {
  const stripePromise = useMemo(
    () => loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""),
    []
  );
  const night =
    typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";

  return (
    <Elements
      stripe={stripePromise}
      options={{ clientSecret, appearance: { theme: night ? "night" : "stripe" } }}
    >
      <AddCardInner onSaved={onSaved} />
    </Elements>
  );
}

function AddCardInner({ onSaved }: { onSaved: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // `disabled` only lands on the next render; a quick second submit must not
  // start a second confirmation.
  const inFlight = useRef(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const { error: setupError } = await stripe.confirmSetup({
        elements,
        redirect: "if_required",
      });
      if (setupError && !setupAlreadySaved(setupError)) {
        setError(setupError.message ?? "Couldn't save the card.");
        return;
      }
      onSaved();
    } catch {
      // Stripe.js itself failed (usually the network). Confirming the same
      // SetupIntent again can't add the card twice: if it was saved, the
      // retry is refused and counted as saved above.
      setError("We couldn't reach the payment provider. Try again — the card can only be added once.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-4 grid gap-4">
      <PaymentElement />
      {error && (
        <FieldError aria-live="polite">
          {error}
        </FieldError>
      )}
      {/* The dialog's corner Close is its one way out (DESIGN.md). */}
      <DialogActions>
        <Button variant="live" type="submit" loading={submitting} pendingLabel="Saving…" disabled={!stripe} className="flex-1">Save card</Button>
      </DialogActions>
    </form>
  );
}
