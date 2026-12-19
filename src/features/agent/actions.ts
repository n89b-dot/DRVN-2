"use server";

import { redirect } from "next/navigation";

import { agentsBetaOn, agentStepOpen, agentTabOpen } from "@/lib/agent/beta";
import { memberContext } from "@/lib/agent/context";
import { loadAgentMode } from "@/lib/agent/member-mode";
import { agentModeAllowsMandates, agentModeRefusal } from "@/lib/agent/mode";
import { applyListingAgentRequest, setAgentLimits, type ListingAgentRequestResult } from "@/lib/capabilities/negotiation";
import { CapabilityError, invokeCapability } from "@/lib/capabilities/types";
import { capture } from "@/lib/analytics";
import { reportError } from "@/lib/monitoring";
import { PAYOUTS_NOT_READY_CODE } from "@/lib/payments/payout-readiness";
import { revalidatePath } from "@/lib/revalidate";
import { createClient } from "@/lib/supabase/server";

import { approvalOutcomeNote, readApprovalOutcome } from "./approval-outcome";

export type AgentState = {
  error?: string;
  ok?: string;
  /** The limits were saved but the paused agent couldn't be resumed (readiness 71). */
  stillPaused?: boolean;
};

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** What the owner sees when the database refuses, without its internals. */
function agentError(code: string | undefined, fallback: string): string {
  switch (code) {
    case "42501":
      return "Your account can't do that right now.";
    case "P0002":
      return "That's no longer there. Reload the page.";
    case "OF002":
    case "OF003":
      return "The offer has moved on since your agent asked. Open the offer to see where it stands.";
    case "OF005":
      return "This offer has expired.";
    case "AG009":
      // The database's own check on the member's agent setting (R-agentmode).
      return "Your agent is set to Off or Suggest in Settings, so it can't negotiate for you.";
    case PAYOUTS_NOT_READY_CODE:
      // Accepting reserves the part; the database refuses while the seller's
      // payouts are off (20261107210000, N244).
      return "This sale can't go ahead until the seller's payouts are set up.";
    default:
      return fallback;
  }
}

/**
 * Needs you: accept what the agent recommended, or dismiss it. Accepting is
 * the owner's own move (agent_approval_decide runs it as them), so it makes
 * a sale exactly as tapping Accept on the offer would. Only an `accepted`
 * outcome is a sale: an offer that expired, moved on or can't be accepted
 * any more says so (N128).
 */
export async function decideAgentApproval(_prev: AgentState, formData: FormData): Promise<AgentState> {
  const { supabase, user } = await requireUser();
  if (!(await agentTabOpen())) return { error: "The agent isn't available yet." };
  const approvalId = String(formData.get("approval_id") ?? "");
  const choice = String(formData.get("choice") ?? "");
  if (!approvalId || (choice !== "accept" && choice !== "dismiss")) return { error: "Missing choice." };

  const { data, error } = await supabase.rpc("agent_approval_decide", { p_approval: approvalId, p_choice: choice });
  if (error) {
    reportError("[agent] approval decision failed", { approvalId, choice, code: error.code });
    return { error: agentError(error.code, "Couldn't record that. Try again.") };
  }
  const outcome = readApprovalOutcome(data);
  capture(user.id, { event: "agent_approval_answered", props: { choice, outcome: outcome ?? "unknown" } });
  revalidatePath("/agent");
  if (outcome === "accepted") {
    // The row leaves Needs you once it's decided, so the answer is the offer
    // itself: accepted, the order, and Cancel before checkout.
    const { data: approval } = await supabase.from("agent_approvals").select("offer_id").eq("id", approvalId).maybeSingle();
    if (approval?.offer_id) {
      revalidatePath(`/offers/${approval.offer_id}`);
      redirect(`/offers/${approval.offer_id}`);
    }
  }
  // agent_approval_decide('dismiss') puts the task back to waiting_for_event
  // and queues nothing: the agent moves again only when the other side does.
  return approvalOutcomeNote(outcome);
}

/**
 * AG-7: a mandate can only be started while the member's agent is set to
 * Act within my limits. The refusal names the setting, so the member knows
 * where to change it.
 */
async function mandateRefusal(userId: string): Promise<string | null> {
  const mode = await loadAgentMode(userId);
  return agentModeAllowsMandates(mode) ? null : agentModeRefusal(mode);
}

/**
 * "Let DRVN handle offers" on one listing, as part of the listing save that
 * carried the choice (review finding 5). The database records what this
 * save's request did to the agent, so the same request again answers from the
 * record and changes nothing; and it changes nothing if the agent or the
 * listing moved on since the form opened (`expectedStamp`, `listingVersion`).
 * The minimum here can only make the listing's floor stricter
 * (agent_mandate_set enforces it); the binding acknowledgement is required.
 */
export type ListingAgentForRequest = {
  requestId: string;
  listingId: string;
  payloadHash: string;
  creation: boolean;
  listingVersion: string;
  expectedStamp: string;
  on: boolean;
  minimumCents: number | null;
  targetCents: number | null;
  style: "firm" | "balanced" | "flexible";
  acknowledgeBinding: boolean;
};

export type ListingAgentOutcome = AgentState & {
  /** The settings moved on since the form opened: nothing was changed. */
  stale?: boolean;
  /** No answer from the database, twice: whether it changed is unknown. */
  unknown?: boolean;
  /** Refused for good on this save: the member's setting, or the agent closed. A new save may go through. */
  refused?: "mode" | "closed";
  /** The listing's agent as this save left it (listing_agent_snapshot's stamp); absent when it isn't known. */
  stamp?: string;
};

const LISTING_AGENT_STALE = "Your agent settings changed. Open the listing to check them.";
// Said in the past: the same save asked again later gets the same answer,
// whatever the setting is by then (second review, finding 4).
const LISTING_AGENT_MODE = "Your agent didn't change, because it was set to Off or Suggest in Settings. Set it to Act within my limits, then save again.";
const LISTING_AGENT_CLOSED = "Your agent didn't change, because it wasn't available. Save again later to set it.";
const LISTING_AGENT_UNKNOWN = "We couldn't confirm your agent's settings. Open the listing to check them.";

/** A SQLSTATE or PostgREST code: the database (or its gateway) answered. */
const DATABASE_ANSWERED = /^([0-9A-Z]{5}|PGRST\d+)$/;

export async function saveListingAgentForRequest(input: ListingAgentForRequest): Promise<ListingAgentOutcome> {
  const { supabase, user } = await requireUser();
  if (input.on && !input.acknowledgeBinding) return { error: "Confirm that your agent's counters are binding offers to sell." };
  // Second review, finding 4: a refusal is the database's to make and record,
  // so the same save is never applied later. It reads the member's setting and
  // the seller step itself; only this environment's switch is told to it.
  const request = { ...input, refuseOnly: !agentsBetaOn() };
  const run = { context: memberContext(user.id, "seller"), supabase };
  let answer: { result: ListingAgentRequestResult | null; code: string | null };
  try {
    answer = await invokeCapability(applyListingAgentRequest, run, request);
    // No answer at all: the first attempt may have committed. The same
    // request and the same choice again either answers from its record or
    // does the work once; it never does it twice.
    if (!answer.result && !(answer.code && DATABASE_ANSWERED.test(answer.code))) {
      answer = await invokeCapability(applyListingAgentRequest, run, request);
    }
  } catch (error) {
    if (error instanceof CapabilityError) return { error: "Check the minimum and target: both are whole dollar amounts above zero." };
    throw error;
  }
  const { result, code } = answer;
  if (!result) {
    reportError("[agent] listing agent request failed", { listingId: input.listingId, code });
    if (!(code && DATABASE_ANSWERED.test(code))) return { error: LISTING_AGENT_UNKNOWN, unknown: true };
    return { error: agentError(code, "Couldn't save your agent's limits. Check the minimum and target.") };
  }
  revalidatePath("/agent");
  if (result.code === "stale") return { error: LISTING_AGENT_STALE, stale: true };
  if (result.code === "closed") return { error: LISTING_AGENT_CLOSED, refused: "closed" };
  if (result.code === "AG009") return { error: LISTING_AGENT_MODE, refused: "mode", stamp: result.stamp };
  if (!result.ok && result.status === "paused") {
    // Readiness 71: the limits are saved, but the database refused to resume
    // it (a suspended account, a mandate that ended meanwhile); the agent
    // handles offers only once it says 'active'.
    reportError("[agent] resume refused", { listingId: input.listingId, code: result.resume_code ?? null });
    return {
      error: `Your agent's limits are saved, but it is still paused and isn't handling offers. ${agentError(result.resume_code ?? undefined, "Couldn't resume it. Try again.")}`,
      stillPaused: true,
      stamp: result.stamp,
    };
  }
  if (!result.ok) {
    reportError("[agent] listing agent refused", { listingId: input.listingId, code: result.code ?? null });
    return { error: agentError(result.code, "Couldn't save your agent's limits. Check the minimum and target."), stamp: result.stamp };
  }
  // Counted once: a replayed request did nothing new.
  if (!result.replayed && result.changed) {
    capture(user.id, input.on
      ? { event: "agent_offers_enabled", props: { style: input.style, has_target: input.targetCents != null } }
      : { event: "agent_offers_disabled" });
  }
  if (!input.on) return { ...(result.changed ? { ok: "Your agent stopped handling offers on this listing." } : {}), stamp: result.stamp };
  return { ok: "Your agent is handling offers on this listing.", stamp: result.stamp };
}

/**
 * "Negotiate for me" (A3b): the buyer's agent on one listing, with a private
 * ceiling on the item or on item + shipping. It opens, counters and accepts
 * within that ceiling; an accepted counter is a purchase the buyer pays for
 * by hand within 24 hours, so the acknowledgement is required. Not offered
 * where the total isn't knowable before checkout (DRVN Shipping).
 */
export async function startBuyerAgent(input: {
  listingId: string;
  ceilingCents: number;
  ceilingBasis: "item" | "total";
  style: "firm" | "balanced" | "flexible";
  acknowledgeBinding: boolean;
}): Promise<AgentState> {
  const { supabase, user } = await requireUser();
  if (!(await agentStepOpen("buyer"))) return { error: "The agent isn't available yet." };
  const refused = await mandateRefusal(user.id);
  if (refused) return { error: refused };
  if (!input.acknowledgeBinding) return { error: "Confirm that an accepted counter is a purchase you'll pay for." };
  if (!Number.isInteger(input.ceilingCents) || input.ceilingCents <= 0) return { error: "Enter the most you'll pay." };

  const { data: listing } = await supabase
    .from("listings")
    .select("id, seller_id, status, shipping_mode, price_cents")
    .eq("id", input.listingId)
    .maybeSingle();
  if (!listing || listing.status !== "active") return { error: "This part isn't for sale right now." };
  if (listing.seller_id === user.id) return { error: "This is your own listing." };
  if (listing.shipping_mode === "drvn") return { error: "Shipping is priced at checkout, so DRVN can't negotiate a total here." };

  let result: { ok: boolean; code: string | null };
  try {
    result = await invokeCapability(setAgentLimits, { context: memberContext(user.id, "buyer"), supabase }, {
      scope: "buyer",
      listingId: input.listingId,
      ceilingCents: input.ceilingCents,
      ceilingBasis: input.ceilingBasis,
      style: input.style,
      acknowledgeBinding: true,
    });
  } catch (error) {
    if (error instanceof CapabilityError) return { error: "Enter your max as a whole dollar amount above zero." };
    throw error;
  }
  if (!result.ok) {
    reportError("[agent] buyer mandate failed", { listingId: input.listingId, code: result.code });
    return { error: agentError(result.code ?? undefined, "Couldn't start your agent. Check your max and try again.") };
  }
  revalidatePath("/agent");
  revalidatePath(`/listings/${input.listingId}`);
  capture(user.id, { event: "negotiate_for_me_started", props: { basis: input.ceilingBasis, style: input.style } });
  return { ok: "Your agent is negotiating. It tells you when there's a deal, and you pay within 24 hours." };
}

/**
 * "Stop negotiating for me" (readiness 64): the buyer ends their own agent on
 * one listing. 'revoked' is the status a member may set that means ended for
 * good (agent_mandate_set_status accepts active, paused, revoked; 'ended' is
 * the system's). The function cancels the open task and dismisses any
 * pending card in the same transaction; offers already made stay as they
 * are — an offer is the buyer's whether a person or their agent sent it.
 */
export async function stopBuyerAgent(_prev: AgentState, formData: FormData): Promise<AgentState> {
  const { supabase, user } = await requireUser();
  const mandateId = String(formData.get("mandate_id") ?? "");
  if (!mandateId) return { error: "Missing mandate." };

  // Owner-only RLS: another member's mandate simply isn't there.
  const { data: mandate, error: readError } = await supabase
    .from("agent_mandates")
    .select("id, listing_id, scope, status")
    .eq("id", mandateId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (readError) {
    reportError("[agent] stop: mandate unreadable", { mandateId, code: readError.code });
    return { error: "Couldn't check your agent just now. Try again." };
  }
  if (!mandate || mandate.scope !== "buyer") return { error: agentError("P0002", "That's no longer there. Reload the page.") };
  if (mandate.status === "revoked" || mandate.status === "ended") return { ok: "Your agent has already stopped on this part." };

  const { data: status, error } = await supabase.rpc("agent_mandate_set_status", { p_mandate: mandate.id, p_status: "revoked" });
  if (error || status !== "revoked") {
    reportError("[agent] stop buyer agent failed", { mandateId, code: error?.code ?? null, status: status ?? null });
    return { error: agentError(error?.code, "Couldn't stop your agent. Try again.") };
  }
  capture(user.id, { event: "negotiate_for_me_stopped" });
  revalidatePath("/agent");
  revalidatePath(`/listings/${mandate.listing_id}`);
  const offerId = String(formData.get("offer_id") ?? "");
  if (offerId) revalidatePath(`/offers/${offerId}`);
  return { ok: "Stopped. Your agent makes no more moves on this part; any offer it already sent stands until it expires." };
}
