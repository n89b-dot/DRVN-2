"use server";

import { revalidatePath } from "@/lib/revalidate";
import { redirect } from "next/navigation";
import { formatPrice } from "@/lib/payments/fee";
import { refundOrder } from "@/lib/payments/refunds";
import { unsettledRefundKeys } from "@/lib/payments/unsettled-refunds";
import { reportError } from "@/lib/monitoring";
import { readCents, unreadMoney } from "@/lib/money";
import { RATE_LIMITS, allowAction, rateLimitMessage } from "@/lib/rate-limit";
import { isOwnedDisputeEvidenceRef } from "@/lib/media-url";
import { sendAdminAlert } from "@/lib/admin/alerts";
import { REFUND_OFFER_HOURS, disputeRefusalMessage } from "./disputes";
import { refundNotReceived } from "@/lib/payments/dispute-clocks";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { postOrderEvent } from "./order-thread";
import { openDisputeCommand } from "./dispute-command";
import { activeReturnState } from "./returns";
import type { CommerceState } from "./action-types";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export async function openDispute(_prev: CommerceState, formData: FormData): Promise<CommerceState> {
  const result = await openDisputeCommand(formData);
  if (result.error) return result;
  revalidatePath("/orders");
  revalidatePath(`/orders/${String(formData.get("order_id"))}`);
  return result;
}

const RETURN_UNDER_WAY =
  "A return is under way, so a refund can't be offered now. The buyer gets the return's refund once you have the part back.";
const ACCEPTED_OFFER =
  "The buyer accepted your refund offer and it's being made, so it can't be changed.";

export async function offerRefund(
  _prev: CommerceState,
  formData: FormData
): Promise<CommerceState> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Missing order." };

  const { data: order } = await admin
    .from("orders")
    .select("id, buyer_id, seller_id, status, total_cents, refund_offer_cents, refund_offered_at")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { error: "Order not found." };
  if (order.seller_id !== user.id) return { error: "That isn't your sale." };
  if (order.status !== "disputed") return { error: "This order isn't in dispute." };
  if (!order.buyer_id) return { error: "The buyer's account is no longer active." };
  // The buyer accepted an offer (its amount kept, its time cleared): its
  // refund is being made, and an accepted offer is never replaced.
  if (order.refund_offer_cents != null && !order.refund_offered_at) return { error: ACCEPTED_OFFER };
  // While a return is under way its own refund settles the case (the
  // database refuses an offer then too). Unknown refuses too, saying so.
  const returning = await activeReturnState(admin, orderId);
  if (returning === null) return { error: "Couldn't check this order's returns. Nothing changed — try again." };
  if (returning) return { error: RETURN_UNDER_WAY };
  // An offer the buyer already accepted may still be with the card provider.
  // A new offer now would be a second refund, not a replacement.
  const unsettled = await unsettledRefundKeys(admin, orderId);
  if (unsettled === null) return { error: "Couldn't check this order's refunds. Nothing changed — try again." };
  if (unsettled.length) {
    return {
      error:
        "A refund on this order is still being confirmed with the card provider. You can make another offer once it has gone through.",
    };
  }

  // §25: the offer can be partial (buyer keeps the item) or full. The amount
  // field is optional — empty means everything still refundable. The 0026
  // engine re-checks the remainder under a row lock either way.
  const { data: payment } = await admin
    .from("payments")
    .select("amount_cents, refunded_cents, status")
    .eq("order_id", orderId)
    .maybeSingle();
  const paidCents = payment?.amount_cents ?? order.total_cents;
  const remainingCents = paidCents - (payment?.refunded_cents ?? 0);
  if (remainingCents <= 0) {
    return { error: "This order has already been fully refunded." };
  }

  const amountRaw = String(formData.get("amount") ?? "").trim();
  let amount = remainingCents;
  if (amountRaw) {
    // Read as every typed amount is ("$1,250"): src/lib/money.ts.
    const typed = readCents(amountRaw);
    if (typed === null || typed <= 0) {
      return { error: unreadMoney("Enter a valid refund amount.", amountRaw) };
    }
    amount = typed;
    if (amount > remainingCents) {
      return {
        error: `That's more than the ${formatPrice(remainingCents)} still refundable on this order.`,
      };
    }
  }

  const { data: offered, error } = await admin
    .from("orders")
    .update({ refund_offer_cents: amount, refund_offered_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("status", "disputed")
    // Never over an accepted offer (the database refuses it too).
    .or("refund_offered_at.not.is.null,refund_offer_cents.is.null")
    .select("id");
  if (error?.code === "42501") {
    return { error: /return is under way/i.test(error.message) ? RETURN_UNDER_WAY : ACCEPTED_OFFER };
  }
  if (error) return { error: error.message };
  // Zero rows means the dispute settled, or the buyer accepted the last
  // offer, between our read and this write: report that, not a success.
  if (!offered?.length) return { error: "This dispute has already been settled, or the buyer accepted your last offer." };

  await postOrderEvent(
    admin,
    orderId,
    user.id,
    `Offered a refund of ${formatPrice(amount)}.`
  );
  // The offer is already recorded; a failed notice must not undo that. The
  // seller is told, because they'd otherwise wait on a buyer who wasn't told.
  const { error: noticeError } = await admin.from("notifications").insert({
    user_id: order.buyer_id,
    kind: "refund_offered",
    section: "marketplace",
    title: "The seller offered a refund",
    body: `${formatPrice(amount)} — review it on the order. The offer stands for ${REFUND_OFFER_HOURS} hours.`,
    href: `/orders/${orderId}`,
    actor_id: user.id,
  });
  if (noticeError) reportError("[disputes] refund offer notification failed", { orderId, noticeError });

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  return {
    ok: noticeError
      ? "Refund offer saved. We couldn't notify the buyer just now — they'll see it on the order."
      : `Refund offer sent to the buyer. It stands for ${REFUND_OFFER_HOURS} hours.`,
  };
}

export async function acceptRefund(
  _prev: CommerceState,
  formData: FormData
): Promise<CommerceState> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Missing order." };

  const { data: order, error: orderError } = await admin
    .from("orders")
    .select("id, buyer_id, seller_id, status, refund_offer_cents, refund_offered_at, refund_offer_expires_at")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) return { error: "Couldn't load this order. Nothing changed — try again." };
  if (!order) return { error: "Order not found." };
  if (order.buyer_id !== user.id) return { error: "That isn't your order." };
  if (order.status !== "disputed" || !order.refund_offer_cents || !order.refund_offered_at) {
    return { error: "There's no refund offer to accept." };
  }
  // The buyer accepts the offer they saw, never whichever is current: a tab
  // left open on a $200 offer must not accept a later $50 one. The form
  // carries the offer's time and amount; either differing (or missing) is
  // refused before anything is claimed, and the page is read again.
  const seenAt = String(formData.get("refund_offered_at") ?? "");
  const seenCents = Number(formData.get("refund_offer_cents") ?? NaN);
  const seenTime = seenAt ? new Date(seenAt).getTime() : NaN;
  if (
    !Number.isFinite(seenTime) ||
    seenTime !== new Date(order.refund_offered_at).getTime() ||
    !Number.isInteger(seenCents) ||
    seenCents !== order.refund_offer_cents
  ) {
    revalidatePath(`/orders/${orderId}`);
    return { error: "The seller changed this offer. Have a look at the new one first." };
  }
  // N92: an offer stands for 48 hours from when it was made, checked here
  // whether or not the cleanup has run (the database refuses the claim
  // below too). The case's own clock carries on regardless.
  if (!order.refund_offer_expires_at || new Date(order.refund_offer_expires_at).getTime() <= Date.now()) {
    return {
      error: `This refund offer expired after ${REFUND_OFFER_HOURS} hours. The seller can make a new one, or you can ask DRVN to step in.`,
    };
  }
  // This offer's identity: the refund it starts is keyed to it, so accepting
  // again after an unconfirmed answer drives the same refund, never a second.
  const offeredAt = order.refund_offered_at;

  const { data: payment } = await admin
    .from("payments")
    .select("provider_reference, amount_cents, refunded_cents")
    .eq("order_id", orderId)
    .maybeSingle();
  if (!payment?.provider_reference) {
    return { error: "No payment on file for this order." };
  }
  if (payment.refunded_cents >= payment.amount_cents) {
    return { error: "This order has already been fully refunded." };
  }

  // One locked step (claim_refund_offer): the offer this buyer saw still
  // stands and hasn't expired, no other refund is on its way, its refund is
  // reserved under the offer's key, and only then is it claimed. Accepting
  // again after an unconfirmed answer adopts the same refund; a second offer
  // can never be accepted beside it.
  //
  // The one refund path (lib/payments/refunds.ts): per-order idempotency,
  // transfer reversal if the seller was already paid, fee reconciliation,
  // and a recovery case instead of a log line if the reversal fails.
  // The amount is the OFFER (§25 — possibly partial, buyer keeps the item);
  // a partial settle restores pre_dispute_status, a full one → refunded.
  const amount = order.refund_offer_cents;
  const outcome = await refundOrder(admin, {
    orderId,
    amountCents: amount,
    reason: "Refund accepted by buyer after dispute",
    initiator: { kind: "buyer_accept", buyerId: user.id },
    resolveDispute: true,
    requestKey: `offer:${orderId}:${offeredAt}`,
    offerClaim: { buyerId: user.id, offeredAt },
  });
  if (!outcome.ok) {
    revalidatePath(`/orders/${orderId}`);
    if (outcome.waiting) {
      return {
        error:
          "An earlier refund on this order is still being confirmed with the card provider. This offer can be accepted once it has gone through.",
      };
    }
    if (outcome.ineligible) {
      // Nothing was claimed or reserved.
      switch (outcome.code) {
        case "changed":
          return { error: "The seller changed this offer. Have a look at the new one first." };
        case "expired":
          return { error: `This refund offer expired after ${REFUND_OFFER_HOURS} hours. Nothing was refunded.` };
        case "claimed":
          return { error: "This refund is already being processed." };
        case "return":
          return {
            error: "A return is under way on this order, so this offer can't be accepted now. Its refund comes once the seller has the part back.",
          };
        default:
          return { error: outcome.error };
      }
    }
    if (!outcome.pending) {
      // The refund was reserved and claimed, then refused at the card
      // provider: give the SAME offer back (its original time, so its key is
      // unchanged) so the buyer can accept it again. Nothing is on its way.
      const { error: restoreError } = await admin
        .from("orders")
        .update({ refund_offered_at: offeredAt })
        .eq("id", orderId)
        .eq("status", "disputed")
        .eq("refund_offer_cents", amount)
        .is("refund_offered_at", null);
      if (restoreError) {
        reportError("[disputes] refund offer not restored after a failed refund", { orderId, restoreError });
      }
    }
    return {
      error: outcome.pending
        ? "Your refund is being confirmed with the card provider. It completes on its own — there's no need to accept again."
        : outcome.error,
    };
  }

  if (order.seller_id) {
    await postOrderEvent(
      admin,
      orderId,
      user.id,
      `Accepted the ${formatPrice(amount)} refund. Dispute closed.`
    );
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  return { ok: `Refund of ${formatPrice(amount)} confirmed.` };
}

export async function closeDispute(
  _prev: CommerceState,
  formData: FormData
): Promise<CommerceState> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Missing order." };

  const { data: order } = await admin
    .from("orders")
    .select("id, buyer_id, seller_id, status, pre_dispute_status")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { error: "Order not found." };
  if (order.buyer_id !== user.id) return { error: "That isn't your order." };
  if (order.status !== "disputed") return { error: "This order isn't in dispute." };

  // Plan 2 item A2: the database makes the change (order_close_dispute), on
  // the same conditions as before: the order is still in dispute, and it is
  // this buyer's (checked above, and again in the same statement).
  const { data: restored, error } = await admin.rpc("order_close_dispute", {
    p_order: orderId,
    p_outcome: "closed_by_buyer",
    p_resolved_at: new Date().toISOString(),
    p_buyer: user.id,
  });
  if (error) return { error: error.message };
  if (!restored) return { error: "This dispute has already been settled." };

  if (order.seller_id) {
    await postOrderEvent(
      admin,
      orderId,
      user.id,
      "Closed the dispute — resolved, no action needed."
    );
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  return { ok: "Dispute closed." };
}

/**
 * Either party asks DRVN to step in (N6), from 3 to 21 business days after
 * the report. escalate_order_dispute (20261107210300) checks the party, the
 * frozen window and, for the buyer, a live refund offer (an expired one never
 * blocks, N92). A not-received case with no valid tracking is then refunded
 * in full at once, through the one refund path.
 */
export async function escalateDispute(
  _prev: CommerceState,
  formData: FormData
): Promise<CommerceState> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Missing order." };

  const { data, error } = await admin.rpc("escalate_order_dispute", { p_order: orderId, p_actor: user.id });
  if (error || !data) {
    reportError("[disputes] escalation failed", { orderId, error });
    return { error: "Couldn't escalate. Nothing changed — try again." };
  }
  const result = data as {
    ok: boolean;
    reason?: string;
    refund_due?: boolean;
    opens_at?: string;
    closed_at?: string;
  };
  if (!result.ok && !(result.reason === "already_escalated" && result.refund_due)) {
    return { error: disputeRefusalMessage(result.reason, result) };
  }

  const { data: order } = await admin
    .from("orders")
    .select("id, buyer_id, seller_id, total_cents, disputed_at, dispute_category")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { error: "Order not found." };
  const byBuyer = order.buyer_id === user.id;

  if (result.ok) {
    const otherParty = byBuyer ? order.seller_id : order.buyer_id;
    if (otherParty) {
      await postOrderEvent(admin, orderId, user.id, "Asked DRVN to step in — the case is now with support.");
      // The escalation stands either way; support works from the case queue,
      // so a missed notice is reported rather than shown.
      const { error: noticeError } = await admin.from("notifications").insert({
        user_id: otherParty,
        kind: "dispute_escalated",
        section: "marketplace",
        title: "A dispute was escalated to DRVN",
        body: byBuyer
          ? "The buyer asked DRVN support to review this case. Unanswered disputes are refunded automatically."
          : "The seller asked DRVN support to review this case.",
        href: `/orders/${orderId}`,
        actor_id: user.id,
      });
      if (noticeError) reportError("[disputes] escalation notification failed", { orderId, noticeError });
    }
    await sendAdminAlert({
      kind: "dispute_escalated",
      title: byBuyer ? "Buyer escalated a dispute" : "Seller escalated a dispute",
      detail: (order.dispute_category ?? "other").replaceAll("_", " "),
      orderId,
      amountCents: order.total_cents,
    });
  }

  // N6: no valid tracking once the seller's 3 business days are up — DRVN
  // refunds in full. The money worker retries anything left pending.
  if (result.refund_due && order.disputed_at) {
    const outcome = await refundNotReceived(admin, orderId, order.disputed_at);
    revalidatePath("/orders");
    revalidatePath(`/orders/${orderId}`);
    if (outcome.ok) {
      return { ok: "No valid tracking was added in time, so DRVN refunded the order in full." };
    }
    return {
      ok: outcome.pending
        ? "Escalated. A full refund is being confirmed with the card provider."
        : "Escalated — DRVN support will review this case.",
    };
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  return { ok: "Escalated — DRVN support will review this case." };
}

const MAX_EVIDENCE_MESSAGE = "You've attached the maximum of 8 photos.";

export async function addDisputeEvidence(
  _prev: CommerceState,
  formData: FormData
): Promise<CommerceState> {
  const { user } = await requireUser();

  if (!(await allowAction(RATE_LIMITS.disputeEvidence, user.id))) {
    return { error: rateLimitMessage(RATE_LIMITS.disputeEvidence) };
  }

  const admin = createAdminClient();
  const orderId = String(formData.get("order_id") ?? "");
  const url = String(formData.get("url") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (!orderId) return { error: "Missing order." };
  // The bare `<uploader>/<order>/<file>` path Storage accepted for this
  // dispute (20261107203000) — the uploader's own, for this order.
  if (!isOwnedDisputeEvidenceRef(url, user.id, orderId)) {
    return { error: "That photo didn't upload correctly — try again." };
  }

  const { data: order } = await admin
    .from("orders")
    .select("id, buyer_id, seller_id, status")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { error: "Order not found." };
  if (![order.buyer_id, order.seller_id].includes(user.id)) {
    return { error: "That isn't your order." };
  }
  if (order.status !== "disputed") {
    return { error: "Evidence can only be added while the dispute is open." };
  }

  // The 8-photo limit is held by the database (20261108130300): the insert
  // counts this party's photos under a per-dispute lock, so two attaches at
  // once can't both pass it. A count here first would race.
  const { error } = await admin.from("dispute_evidence").insert({
    order_id: orderId,
    uploader_id: user.id,
    url,
    storage_path: url,
    note: note || null,
  });
  if (error?.code === "23514") return { error: MAX_EVIDENCE_MESSAGE };
  if (error) return { error: error.message };
  // Attached evidence is in use (the media reference check reads
  // storage_path); stamp its staging row so the 48h sweep needn't re-check.
  const { error: stagedError } = await admin
    .from("staged_uploads")
    .update({ consumed_at: new Date().toISOString() })
    .eq("bucket", "dispute-evidence")
    .eq("path", url)
    .eq("owner_id", user.id)
    .is("consumed_at", null);
  if (stagedError) reportError("[disputes] evidence finalize failed", stagedError);

  revalidatePath(`/orders/${orderId}`);
  return { ok: "Photo attached to the dispute." };
}
