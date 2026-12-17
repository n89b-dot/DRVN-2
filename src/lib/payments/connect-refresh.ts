import "server-only";

import type Stripe from "stripe";

import { reportError } from "@/lib/monitoring";
import type { createAdminClient } from "@/lib/supabase/admin";

import { connectAccountFields } from "./connect-requirements";
import { applyAccountUpdate } from "./settlement";
import { stripeClient } from "./stripe";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Whether the seller of this order is payable, read from Stripe now and
 * stored (Round 9). The payout deadline asks before it cancels a sale: the
 * stored flag can be an older event's word. Null when it can't be told (no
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
    const account = await retrieve(profile.stripe_account_id);
    // Stored as the webhook would, so every reader agrees with Stripe.
    await applyAccountUpdate(admin, account);
    return connectAccountFields(account).payouts_enabled;
  } catch (error) {
    reportError("[connect-refresh] seller account could not be read", { orderId, error });
    return null;
  }
}
