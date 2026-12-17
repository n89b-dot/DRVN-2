import "server-only";

import type Stripe from "stripe";

import { reportError } from "@/lib/monitoring";
import type { createAdminClient } from "@/lib/supabase/admin";

import { applyAccountUpdate } from "./settlement";
import { stripeClient } from "./stripe";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Whether the seller of this order is payable, read from Stripe now and
 * stored (Round 9). The payout deadline asks before it cancels a sale: the
 * stored flag can be an older event's word. Stripe's yes counts for the pass
 * whatever was stored since; a no defers to the stored answer. Null when it can't be told (no
 * account on record, or Stripe didn't answer): the deadline then waits.
 */
export async function sellerPayableNow(
  admin: Admin,
  orderId: string,
  retrieve: (accountId: string) => Promise<Stripe.Account> = (id) => stripeClient().accounts.retrieve(id)
): Promise<boolean | null> {
  const { data: order, error: orderError } = await admin.from("orders").select("seller_id").eq("id", orderId).maybeSingle();
  if (orderError || !order?.seller_id) return null;
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("stripe_account_id")
    .eq("id", order.seller_id)
    .maybeSingle();
  if (profileError || !profile?.stripe_account_id) return null;
  try {
    const readAt = new Date();
    const account = await retrieve(profile.stripe_account_id);
    // Stored as the webhook would, so every reader agrees with Stripe.
    await applyAccountUpdate(admin, account, readAt);
    // Stripe's own yes is a yes for this pass, whatever was stored since: a
    // pass never cancels a sale after Stripe said the seller can be paid.
    if (account.payouts_enabled === true) return true;
    // A no defers to what is stored, which a newer read may have made a yes.
    const { data: now, error: nowError } = await admin
      .from("profiles")
      .select("payouts_enabled")
      .eq("id", order.seller_id)
      .maybeSingle();
    if (nowError || !now) return null;
    return now.payouts_enabled === true;
  } catch (error) {
    reportError("[connect-refresh] seller account could not be read", { orderId, error });
    return null;
  }
}
