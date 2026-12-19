import "server-only";
import { mapBounded } from "@/lib/map-bounded";
import { jobHeartbeat } from "@/lib/job-lease";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { stripeClient } from "./stripe";
import { settleIntent } from "./settlement";
import { clearPublicData } from "@/lib/supabase/clear-public-data";
import { reportError } from "@/lib/monitoring";

/** A failed cancellation is never evidence that a charge did not happen. */
export async function resolveExpiryIntent(
  intent: Stripe.PaymentIntent,
  cancel: () => Promise<Stripe.PaymentIntent>,
  settle: (captured: Stripe.PaymentIntent) => Promise<boolean>,
): Promise<"cancelled" | "settled"> {
  if (intent.status === "succeeded") {
    if (!(await settle(intent))) throw new Error("Captured expiry needs settlement retry");
    return "settled";
  }
  if (intent.status === "processing") throw new Error("Payment is processing; retain reservation");
  const terminal = intent.status === "canceled" ? intent : await cancel();
  if (terminal.status !== "canceled") throw new Error("Payment cancellation uncertain; retain reservation");
  return "cancelled";
}

type Admin = ReturnType<typeof createAdminClient>;
/** How long one request goes on starting releases. Each can wait on Stripe
 *  twice, for up to 3 s a time, so a request waits for this and the one it is in. */
const RELEASE_BUDGET_MS = 5000;
type ExpiryJob = { id: string; lease_id: string; payload: { order_id: string } };

export async function processReservationExpiries() {
  const admin = createAdminClient();
  const queued = await admin.rpc("release_expired_reservations", {});
  if (queued.error) throw new Error("Reservation expiry scheduling failed");
  const claimed = await admin.rpc("claim_remediation_jobs", { p_kind: "reservation_expiry", p_limit: 10 });
  if (claimed.error) throw new Error("Reservation expiry claim failed");
  let completed = 0, failed = 0;
  await mapBounded((claimed.data ?? []) as unknown as ExpiryJob[], 4, async (job) => {
    if (await expireReservation(admin, job)) completed++;
    else failed++;
  });
  // A released reservation puts the part back on sale for everyone.
  if (completed) clearPublicData("listings");
  return { completed, failed };
}

/**
 * Gives back, now, the parts among `listingIds` that a checkout is holding
 * past its time, for the buyer or seller who has reached them. The same
 * expiry the jobs run, brought forward: the old payment is cancelled first, a
 * captured one is settled instead (that buyer has the part), and one still
 * processing keeps the hold. One already being worked on, or waiting to be
 * tried again, is left to that.
 *
 * Only so many fit in one request (RELEASE_BUDGET_MS): the rest stay held, and
 * the sweep has them once their claim runs out, two minutes on.
 *
 * `held` are the parts that are still held, for the caller to refuse. Nothing
 * is thrown: a hold that couldn't be released is a held one.
 */
export async function releaseLapsedHolds(
  admin: Admin,
  input: {
    listingIds: readonly string[];
    /** The buyer who is asking: their own cart checkout is theirs to finish. */
    buyerId?: string | null;
  }
): Promise<{ held: string[] }> {
  const ids = [...new Set(input.listingIds)];
  if (!ids.length) return { held: [] };
  const claimed = await admin.rpc("claim_lapsed_holds", {
    p_listings: ids,
    p_except_buyer: input.buyerId ?? undefined,
  });
  if (claimed.error) {
    reportError("[checkout] lapsed holds couldn't be claimed", { error: claimed.error });
    return { held: ids };
  }
  let released = false;
  const stopAt = Date.now() + RELEASE_BUDGET_MS;
  // One at a time: the orders of one basket share one payment.
  await mapBounded((claimed.data ?? []) as unknown as ExpiryJob[], 1, async (job) => {
    if (Date.now() >= stopAt) return;
    if (await expireReservation(admin, job)) released = true;
  }).catch((error: unknown) => reportError("[checkout] a lapsed hold's release failed", { error }));
  if (released) clearPublicData("listings");
  const after = await admin.from("listings").select("id, status").in("id", ids);
  if (after.error) return { held: ids };
  return { held: after.data.filter((listing) => listing.status === "reserved").map((listing) => listing.id) };
}

/** One claimed expiry, through to its acknowledgement. False when the hold
 *  has to stay. */
async function expireReservation(admin: Admin, job: ExpiryJob): Promise<boolean> {
  let failure: string | undefined;
  try {
    await jobHeartbeat(admin, job)();
    const order = await admin.from("orders").select("status,buyer_id").eq("id", job.payload.order_id).maybeSingle();
    if (order.error) throw new Error("Expiry order lookup failed");
    if (order.data && ["pending", "requires_action"].includes(order.data.status)) {
      const payment = await admin.from("payments").select("provider,provider_reference").eq("order_id", job.payload.order_id).single();
      if (payment.error) throw new Error("Expiry payment lookup failed");
      const ref = payment.data.provider_reference;
      let captured = false;
      if (ref) {
        if (payment.data.provider !== "stripe") throw new Error("Unsupported expiry provider; recovery required");
        const stripe = stripeClient();
        const intent = await stripe.paymentIntents.retrieve(ref, {}, { timeout: 3000, maxNetworkRetries: 0 });
        if (intent.metadata.buyer_id !== order.data.buyer_id || !intent.metadata.order_id?.split(",").includes(job.payload.order_id)) {
          throw new Error("Expiry provider ownership mismatch");
        }
        captured = await resolveExpiryIntent(intent,
          () => stripe.paymentIntents.cancel(ref, { cancellation_reason: "abandoned" }, { idempotencyKey: `expiry:${ref}`, timeout: 3000, maxNetworkRetries: 0 }),
          (value) => settleIntent(admin, value, true)) === "settled";
      }
      if (!captured) {
        const expired = await admin.rpc("finish_reservation_expiry", { p_job: job.id, p_lease: job.lease_id, p_reference: ref });
        if (expired.error) throw new Error(`Expiry held for reconciliation: ${expired.error.message}`);
      }
    }
  } catch (error) { failure = error instanceof Error ? error.message : "Expiry failed"; }
  const finished = await admin.rpc("finish_remediation_job", { p_id: job.id, p_lease: job.lease_id, p_error: failure });
  if (finished.error) throw new Error("Expiry acknowledgement failed");
  return failure === undefined;
}
