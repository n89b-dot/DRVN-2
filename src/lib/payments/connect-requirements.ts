import type Stripe from "stripe";

/**
 * What DRVN stores from a seller's connected Stripe account, read the same
 * way by both writers: the return from Stripe's onboarding
 * (syncConnectAccount, ./connect.ts) and the `account.updated` webhook
 * (applyAccountUpdate, ./settlement.ts).
 *
 * `payout_requirements_due` (20261218100000) is whether Stripe lists
 * anything currently due or past due. It is read from the data alone, not
 * from whether payouts are on: with payouts on and something due, Stripe can
 * pause them later, and the Payouts page asks the seller to finish then too.
 */
export type ConnectAccountFields = {
  payouts_enabled: boolean;
  payout_details_submitted: boolean;
  payout_requirements_due: boolean;
};

/** Whether Stripe lists anything currently due or past due on the account. */
export function stripeRequirementsDue(account: Pick<Stripe.Account, "requirements">): boolean {
  const req = account.requirements;
  return (req?.currently_due?.length ?? 0) > 0 || (req?.past_due?.length ?? 0) > 0;
}

/** The profile columns both writers store from Stripe's account object. */
export function connectAccountFields(
  account: Pick<Stripe.Account, "payouts_enabled" | "details_submitted" | "requirements">,
): ConnectAccountFields {
  return {
    payouts_enabled: account.payouts_enabled === true,
    payout_details_submitted: account.details_submitted === true,
    payout_requirements_due: stripeRequirementsDue(account),
  };
}
