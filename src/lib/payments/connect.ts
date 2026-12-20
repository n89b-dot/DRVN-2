import { stripeClient } from "./stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { reportError } from "@/lib/monitoring";
import { connectAccountFields } from "./connect-requirements";
import { canTakeSales, payoutSetupState, type PayoutSetupState } from "./payout-readiness";

/**
 * Stripe Connect linkage (Rev D R1). Mirrors customers.ts: the profile holds
 * only the pointer (`stripe_account_id`, migration 0016) plus three synced
 * fields, `payouts_enabled` and `payout_details_submitted` (20261108100000)
 * and `payout_requirements_due` (20261218120000); everything else — KYC
 * state, bank details, payout schedule — lives at Stripe.
 *
 * Express accounts: Stripe hosts onboarding and the seller dashboard, we
 * hold the transfer destination. None of the three is ever set by the user:
 * all are written server-side from Stripe's own account object, on return
 * from an account link and on every `account.updated` webhook, through the
 * one reading in ./connect-requirements.ts.
 *
 * Nothing replaces or clears `stripe_account_id` once it is set: the only
 * write is the first one below, and the database refuses a member's change
 * (guard_profile_columns). That first write also sets
 * `payout_requirements_due` back to null, so an answer about one account is
 * never shown for another.
 */

export type ConnectStatus = {
  accountId: string | null;
  payoutsEnabled: boolean;
  /** The seller has submitted their details to Stripe (setup started). */
  detailsSubmitted: boolean;
  /** A sale passed the payout deadline before payouts were enabled. */
  restricted: boolean;
  /** Stripe lists something currently due or past due (KYC, a bank
   *  account…), including while payouts are on; null until Stripe has been
   *  read for this account. */
  requirementsDue: boolean | null;
};

/** The seller's connected account, or null when they have none. A failed
 *  read throws (R2-05): null means "no account", and treating an outage as
 *  that would show a connected seller "Not set up" and let onboarding
 *  create a second account. */
export async function getConnectAccountId(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("stripe_account_id")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`Connect account lookup failed: ${error.message}`);
  return data?.stripe_account_id ?? null;
}

export async function getOrCreateConnectAccount(userId: string, email?: string | null) {
  const existing = await getConnectAccountId(userId);
  if (existing) return existing;

  const account = await stripeClient().accounts.create(
    {
      type: "express",
      email: email ?? undefined,
      metadata: { user_id: userId },
      capabilities: { transfers: { requested: true } },
      business_profile: { product_description: "Selling car parts on DRVN" },
      // A refund after the seller was paid is taken back from their Stripe
      // balance; if that runs negative, Stripe tries their bank before DRVN
      // carries the loss (Express defaults to this; it is stated so it can't
      // silently change). Existing accounts: scripts/owner/stripe-negative-balances.mjs.
      settings: { payouts: { debit_negative_balances: true } },
    },
    // One connected account per seller even under a double-submit.
    { idempotencyKey: `account:${userId}` }
  );

  const admin = createAdminClient();
  const { data: stored, error } = await admin
    .from("profiles")
    .update({ stripe_account_id: account.id, payout_requirements_due: null })
    .eq("id", userId)
    .is("stripe_account_id", null)
    .select("stripe_account_id");
  // An unsaved pointer would orphan this account and create another on a
  // later visit, so the caller gets a retryable error instead of the id.
  if (error) throw new Error(`Connect account pointer write failed: ${error.message}`);
  if (stored?.length) return account.id;

  // Nothing matched: a concurrent request stored its id first. Use that one.
  const winner = await getConnectAccountId(userId);
  if (!winner) throw new Error("Connect account pointer was not saved");
  return winner;
}

/** Stripe-hosted onboarding (or resumption) link for the seller's account. */
export async function createOnboardingLink(accountId: string, siteUrl: string) {
  const link = await stripeClient().accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    // Return lands on a route that re-syncs payouts_enabled before Settings.
    return_url: `${siteUrl}/settings/payouts/return`,
    refresh_url: `${siteUrl}/settings/payouts/return?refresh=1`,
  });
  return link.url;
}

/**
 * Pulls the account's live state from Stripe and stores it, the same three
 * fields the `account.updated` webhook stores (applyAccountUpdate). Keyed by
 * account id.
 */
export async function syncConnectAccount(accountId: string): Promise<ConnectStatus> {
  // When the answer was asked for: an answer to an older question never
  // overwrites a newer one (store_connect_account_read, 20261221230000).
  const readAt = new Date();
  const account = await stripeClient().accounts.retrieve(accountId);
  const fields = connectAccountFields(account);

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("store_connect_account_read", {
    p_account: accountId,
    p_read_at: readAt.toISOString(),
    p_payouts_enabled: fields.payouts_enabled,
    p_details_submitted: fields.payout_details_submitted,
    p_requirements_due: fields.payout_requirements_due,
  });
  if (error) {
    reportError("[connect] failed to store payout setup state", { accountId, error });
  }
  const stored = (data ?? null) as { applied?: boolean; payouts_enabled?: boolean; restricted?: boolean } | null;

  return {
    accountId,
    // A newer answer stored meanwhile is the one that stands.
    payoutsEnabled: stored && stored.applied === false ? stored.payouts_enabled === true : fields.payouts_enabled,
    detailsSubmitted: fields.payout_details_submitted,
    restricted: stored?.restricted === true,
    requirementsDue: fields.payout_requirements_due,
  };
}

/**
 * Publish gate (N244, 20261108100000): with real payments a seller can put
 * a listing live once their Stripe setup has started — details submitted,
 * even while Stripe verifies them — and isn't restricted by the payout
 * deadline. The money waits for payouts enabled. With the stub provider
 * there is no money loop to protect, so no gate.
 */
export async function sellerCanPublish(userId: string): Promise<boolean> {
  const state = await getPayoutSetupState(userId);
  return state === null || canTakeSales(state);
}

/** Where the seller's payout setup stands; null with the stub provider,
 *  which has no gate. A failed read is reported and counts as setup not
 *  started, as it always has: the publish gate refuses rather than lets a
 *  seller through on an outage. */
export async function getPayoutSetupState(userId: string): Promise<PayoutSetupState | null> {
  const { getPaymentProvider } = await import("./provider");
  if (getPaymentProvider().name !== "stripe") return null;
  try {
    return payoutSetupState(await getConnectStatus(userId));
  } catch (error) {
    reportError("[connect] payout setup read failed", { userId, error });
    return "not_started";
  }
}

/** The seller's stored Connect state — no Stripe round-trip. A failed read
 *  throws: a page must say it couldn't check, never show "Not set up". */
export async function getConnectStatus(userId: string): Promise<ConnectStatus> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("stripe_account_id, payouts_enabled, payout_details_submitted, payout_restricted_at, payout_requirements_due")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`Payout setup read failed: ${error.message}`);
  return {
    accountId: data?.stripe_account_id ?? null,
    payoutsEnabled: data?.payouts_enabled ?? false,
    detailsSubmitted: data?.payout_details_submitted ?? false,
    restricted: Boolean(data?.payout_restricted_at),
    requirementsDue: data?.payout_requirements_due ?? null,
  };
}

/**
 * Of these sellers, the ones a buyer can't pay right now: the same answer as
 * `private.seller_can_take_payment`, from the same stored columns
 * (`payoutSetupState`). Empty with the stub provider, which has no gate.
 *
 * The part page, the cart and add to cart ask this so a part that can't be
 * bought says so before anyone fills in a checkout. It is a courtesy read:
 * a failed one is reported and treated as "all can", because the database
 * still refuses to reserve such a seller's part at checkout. Checkout's own
 * basket asks `strict` (review finding 9): there a failed read throws, so
 * nothing is planned or reserved on a guess.
 */
export async function sellersNotTakingPayment(
  sellerIds: string[],
  options: { strict?: boolean } = {}
): Promise<Set<string>> {
  const ids = [...new Set(sellerIds.filter(Boolean))];
  const blocked = new Set<string>();
  if (!ids.length) return blocked;
  const { getPaymentProvider } = await import("./provider");
  if (getPaymentProvider().name !== "stripe") return blocked;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("id, stripe_account_id, payouts_enabled, payout_details_submitted, payout_restricted_at")
    .in("id", ids);
  if (error || !Array.isArray(data)) {
    reportError("[connect] seller payment read failed", { error });
    if (options.strict) throw new Error("Could not check seller payment eligibility");
    return blocked;
  }
  const rows = new Map(data.map((row) => [row.id, row]));
  for (const id of ids) {
    const row = rows.get(id);
    const state = row
      ? payoutSetupState({
          accountId: row.stripe_account_id ?? null,
          payoutsEnabled: row.payouts_enabled ?? false,
          detailsSubmitted: row.payout_details_submitted ?? false,
          restricted: Boolean(row.payout_restricted_at),
        })
      : "not_started";
    if (!canTakeSales(state)) blocked.add(id);
  }
  return blocked;
}
