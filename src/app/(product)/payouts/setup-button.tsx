"use client";

import { Button, FieldError } from "@/components/ui";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";

import { startConnectOnboarding } from "../settings/payouts-actions";

/**
 * The one payout setup action, under whatever name the state gives it: Set
 * up payouts, Finish payout setup, Check payout setup (black, the seller's
 * move) or Update payout details (white). Each opens Stripe's own pages;
 * Stripe's return reads the account again.
 *
 * Safe to retry after a lost response: an existing payout account is
 * reused, and the worst case is a second Stripe link.
 */
export function SetupButton({ label, live = false }: { label: string; live?: boolean }) {
  const [state, action, pending] = useRecoverableAction<{ error?: string }>(
    async () => (await startConnectOnboarding()) ?? {},
    "Couldn't open Stripe just now. Try again.",
  );
  return (
    <form action={action} className="grid justify-items-start gap-2">
      <Button type="submit" variant={live ? "live" : undefined} loading={pending} pendingLabel="Opening Stripe…">
        {label}
      </Button>
      {state.error && <FieldError aria-live="polite">{state.error}</FieldError>}
    </form>
  );
}
