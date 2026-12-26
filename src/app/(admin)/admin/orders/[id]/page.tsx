import Link from "next/link";
import { notFound } from "next/navigation";

import {
  Alert,
  Badge,
  Block,
  buttonClass,
  Deck,
  FactText,
  KeyValueTable,
  PageHead,
  PhotoGrid,
  PhotoSet,
  PhotoTile,
  RowList,
  RowMeta,
  SectionLabel,
  SettingRow,
  Statement,
  TextLink,
  TileHead,
} from "@/components/ui";
import { ConditionSummary, conditionMaterialDiff, type ConditionSnapshot } from "@/components/condition-summary";
import {
  adminAddNote,
  adminForceRefund,
  adminMessageParties,
  adminRejectReturn,
  adminReopenDispute,
  adminResolveForSeller,
  adminSettleReturn,
} from "@/lib/admin/actions";
import { PROOF_REASON_LABEL, type ProofReason } from "@/lib/shipping/delivery-proof";
import { OfferRound, StatusChip, statusWord } from "@/components/commerce";
import { getOrderDetail } from "@/lib/admin/queries";
import { adminReadClient } from "@/lib/admin/guard";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { dateSaid, dayTimeSaid, personLabel, plural } from "@/lib/format";

import { ActionDialog } from "../../_components/action-dialog";

export const dynamic = "force-dynamic";

const INTENT_STATE: Record<string, string> = {
  holding: "held — clearing window",
  ready: "due — next worker pass",
  processing: "transferring now",
  blocked_unpayable: "stuck — seller not payable",
  failed: "transfer failed — see Payments",
  cancelled: "no transfer — cancelled",
};

/**
 * What actually moved to the seller: the amount the transfer was dispatched
 * with (or, for intents from before dispatch amounts were frozen, the intent's
 * amount). total − fee is what the seller was owed before refunds and label
 * costs, not what was sent, so it is never shown as the transfer.
 */
function transferredValue(
  order: { transfer_reference: string | null; transferred_at: string | null },
  intent: { status: string; amount_cents: number; dispatch_amount_cents: number | null; transfer_reference: string | null } | null
): string {
  if (intent?.status === "transferred") {
    return `${formatPrice(intent.dispatch_amount_cents ?? intent.amount_cents)} · ${days(order.transferred_at)}`;
  }
  if (order.transfer_reference) {
    // A transfer recorded on the order with no intent row predates intents;
    // its amount isn't held locally — Stripe has it under the reference.
    return `Transferred (amount not recorded) · ${order.transfer_reference} · ${days(order.transferred_at)}`;
  }
  if (intent) return INTENT_STATE[intent.status] ?? intent.status;
  return "Not transferred";
}

/** A deadline day, read in UTC as the database keeps it: "Dec 18". */
function dateOnly(iso: string | null): string {
  return iso ? dateSaid(iso, "UTC") : "—";
}

/** A deadline moment, in UTC and saying so: "Dec 18, 10:43 PM UTC". */
function dateTime(iso: string | null): string {
  return iso ? `${dayTimeSaid(iso, "UTC")} UTC` : "—";
}

function days(iso: string | null): string {
  if (!iso) return "—";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d === 0 ? "today" : `${d}d ago`;
}

/**
 * One order, everything an intervention needs on a single sheet: the money
 * state (charged / transferred / refunded), the dispute block, both parties
 * with their history, the order thread, and the action rail. The refund
 * button drives lib/payments/refunds.ts — reversal, fee reconciliation and
 * recovery cases included — never the Stripe dashboard.
 */
export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detail = await getOrderDetail(id);
  if (!detail) notFound();
  const { order, items, payment, transferIntent, buyer, seller, messages, evidence, audit, timeline } =
    detail;

  // Agent provenance (plan: admin controls 4): an order made from an offer
  // shows every round, which were the agent's, and the mandate version each
  // was made under, so "the seller didn't mean it" can be checked.
  // Each of these reads that fails says so in its own block, so the rest of
  // the sheet still works: never a hidden negotiation, proof or Reopen.
  const admin = await adminReadClient();
  const { data: originOffer, error: originError } = await admin
    .from("orders")
    .select("origin_offer_id")
    .eq("id", id)
    .maybeSingle();
  const { data: rounds, error: roundsError } = originOffer?.origin_offer_id
    ? await admin
        .from("offer_rounds")
        .select("round_no, actor_role, kind, amount_cents, created_at, actor_task_id, mandate_version")
        .eq("offer_id", originOffer.origin_offer_id)
        .order("round_no")
        .limit(100)
    : { data: null, error: null };
  const negotiationFailed = Boolean(originError || roundsError);

  // N91/N95 (20261107210300): every closed case and reopen, and the
  // verified-proof record of each delivered parcel. Gated console reads.
  const [{ data: disputeHistory, error: historyError }, { data: proofs, error: proofsError }] = await Promise.all([
    admin
      .from("order_dispute_history")
      .select("id, event, kind, category, outcome, resolved_at, created_at, note")
      .eq("order_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    admin
      .from("delivery_proofs")
      .select("shipment_id, verdict, reasons, carrier_delivered_at, destination_match, signature_required, signed_by")
      .eq("order_id", id)
      .order("evaluated_at", { ascending: false })
      .limit(5),
  ]);
  // Round 9, review five (8): a contested return waits for support, who
  // settle it for its own amount or decide it for the seller.
  const { data: escalatedReturns, error: returnError } = await admin
    .from("returns")
    .select("id, refund_amount_cents, label_deduction_cents")
    .eq("order_id", id)
    .eq("status", "escalated")
    .limit(1);
  const escalatedReturn = escalatedReturns?.[0] ?? null;

  const resolvedInApp = (disputeHistory ?? []).some((h) => h.event === "resolved" && h.kind === "in_app");

  const refundable = order.total_cents - order.refunded_cents;
  const disputed = order.status === "disputed";
  const reopenStatus = !disputed && ["paid", "shipped", "delivered", "completed"].includes(order.status);
  const reopenable = !historyError && reopenStatus && resolvedInApp;
  // Whether it could be reopened depends on the history nobody could read.
  const reopenUnknown = Boolean(historyError) && reopenStatus;

  const title = items[0]?.title ?? `Order ${order.id.slice(0, 8)}`;
  const person = (p: { id: string | null; suspendedAt: string | null } & Parameters<typeof personLabel>[0], facts: string) => (
    <>
      <Link href={`/admin/users/${p.id}`} className="font-semibold hover:text-ink">
        {personLabel(p)}
      </Link>
      {p.suspendedAt ? (
        <>
          {" "}
          <StatusChip tone="danger">Suspended</StatusChip>
        </>
      ) : null}
      <br />
      {facts}
    </>
  );

  return (
    <>
      <nav aria-label="Breadcrumb" className="mt-2">
        <TextLink href="/admin/orders">← Orders</TextLink>
      </nav>

      <PageHead eyebrow={`${order.id.slice(0, 8)} · placed ${days(order.created_at)} · ${formatPrice(order.total_cents)}`}>
        {/* The state is the first word, in ink; the part follows in grey. */}
        <Statement size="s">
          <strong>{statusWord(order.status)}:</strong> {title}
        </Statement>
      </PageHead>

      {disputed && (
        <Alert
          tone="warn"
          role="status"
          className="mb-6"
          title={
            <>
              Dispute — {(order.dispute_category ?? "other").replaceAll("_", " ")} · opened{" "}
              {days(order.disputed_at)}
            </>
          }
          after={
            evidence.length > 0 && (
              <div className="col-span-full mt-2">
                <SectionLabel>Evidence ({evidence.length})</SectionLabel>
                <PhotoSet images={evidence.map((e) => ({ url: e.url, alt: e.note ?? "Dispute evidence" }))} label="Dispute evidence">
                  <PhotoGrid className="!mt-1">
                    {evidence.map((e, index) => (
                      <PhotoTile key={e.id} view={index} title={e.note ?? undefined}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={e.url} alt={e.note ?? "Dispute evidence"} className="h-full w-full object-cover" />
                      </PhotoTile>
                    ))}
                  </PhotoGrid>
                </PhotoSet>
              </div>
            )
          }
        >
            {order.dispute_reason ?? "No reason text given."}
            {order.refund_offer_cents
              ? ` The seller has offered ${formatPrice(order.refund_offer_cents)} — awaiting the buyer.`
              : ""}
            {order.dispute_escalated_at
              ? order.dispute_escalated_by
                ? order.dispute_escalated_by === order.seller_id
                  ? " Escalated by the seller — support owes this case a decision."
                  : order.dispute_escalated_by === order.buyer_id
                    ? " Escalated by the buyer — support owes this case a decision."
                    : " Reopened by support."
                : " Escalated by the SLA sweep."
              : ""}
        </Alert>
      )}

      <Deck layout="split" className="mb-8">
        {/* The record: what support can do, then what happened. */}
        <div className="grid grid-cols-1 content-start gap-6">
          <Block as="section" aria-label="What support can do">
            <TileHead label="What support can do" />
            {/* Flush with the heading and with Fulfilment's rows below. */}
            <div className="mt-2 grid">
              {refundable > 0 && payment?.provider_reference ? (
                <SettingRow
                  className="px-0"
                  title={disputed ? "Force refund" : "Refund order"}
                  value={
                    order.transfer_reference
                      ? `Refunds the buyer and reverses the seller's transfer proportionally. ${formatPrice(refundable)} remains refundable.`
                      : `Refunds the buyer. No transfer has been made yet, so nothing needs reclaiming. ${formatPrice(refundable)} remains refundable.`
                  }
                  control={
                    <ActionDialog
                      action={adminForceRefund}
                      cannotUndo
                      title="Force refund"
                      trigger={disputed ? "Force refund" : "Refund order"}
                      hidden={{ order_id: order.id }}
                      confirmNote={
                        order.transfer_reference
                          ? `Refunds the buyer AND reverses the seller's transfer proportionally. ${formatPrice(refundable)} remains refundable.`
                          : `Refunds the buyer. No transfer has been made yet, so nothing needs reclaiming. ${formatPrice(refundable)} remains refundable.`
                      }
                      fields={[
                        {
                          kind: "amount",
                          label: `Amount (${order.currency})`,
                          hint: "Blank = refund everything left.",
                        },
                        { kind: "reason" },
                      ]}
                      submitLabel="Refund"
                    />
                  }
                />
              ) : (
                <SettingRow
                  className="px-0"
                  title="Refund"
                  value={payment?.provider_reference ? "Fully refunded: nothing is left to send back." : "No captured payment to refund."}
                />
              )}
              {disputed && (
                <SettingRow
                  className="px-0"
                  title="Resolve for seller"
                  value="Closes the dispute with no refund and restores the order to its pre-dispute status. Both parties are notified."
                  control={
                    <ActionDialog
                      action={adminResolveForSeller}
                      title="Resolve for seller"
                      trigger="Resolve for seller"
                      triggerClassName={buttonClass()}
                      hidden={{ order_id: order.id }}
                      confirmNote="Closes the dispute with no refund and restores the order to its pre-dispute status. Both parties are notified."
                      fields={[{ kind: "reason" }]}
                      submitLabel="Close dispute"
                    />
                  }
                />
              )}
              {returnError ? (
                <SettingRow
                  className="px-0"
                  title="Return"
                  value="Whether a return is waiting for support couldn't be read. Reload to try again."
                />
              ) : escalatedReturn ? (
                <>
                  <SettingRow
                    className="px-0"
                    title="Settle the return"
                    value={`The seller contests the returned part. Settle it for what the buyer is owed: the return is completed and refunds that amount, never more than ${formatPrice(refundable)} left on the order.`}
                    control={
                      <ActionDialog
                        action={adminSettleReturn}
                        cannotUndo
                        title="Settle the return"
                        trigger="Settle the return"
                        triggerClassName={buttonClass()}
                        hidden={{ order_id: order.id, return_id: escalatedReturn.id }}
                        confirmNote={`Completes the return and refunds the buyer the amount you enter. The return asked for ${formatPrice(Math.max(0, (escalatedReturn.refund_amount_cents ?? 0) - escalatedReturn.label_deduction_cents))}.`}
                        fields={[
                          { kind: "amount", label: `Amount the buyer is owed (${order.currency})` },
                          { kind: "reason" },
                        ]}
                        submitLabel="Settle and refund"
                      />
                    }
                  />
                  <SettingRow
                    className="px-0"
                    title="Decide for the seller"
                    value="Rejects the return with no refund. Both parties are told."
                    control={
                      <ActionDialog
                        action={adminRejectReturn}
                        title="Decide for the seller"
                        trigger="Decide for the seller"
                        triggerClassName={buttonClass()}
                        hidden={{ order_id: order.id, return_id: escalatedReturn.id }}
                        confirmNote="Rejects the return with no refund. Both parties are told."
                        fields={[{ kind: "reason" }]}
                        submitLabel="Reject the return"
                      />
                    }
                  />
                </>
              ) : null}
              {reopenUnknown && (
                <SettingRow
                  className="px-0"
                  title="Reopen dispute"
                  value="The dispute history couldn't be read, so whether this order can be reopened isn't known. Reload to try again."
                />
              )}
              {reopenable && (
                <SettingRow
                  className="px-0"
                  title="Reopen dispute"
                  value="Starts a follow-up case with support on a fresh clock. The earlier decision stays on record."
                  control={
                    <ActionDialog
                      action={adminReopenDispute}
                      title="Reopen dispute"
                      trigger="Reopen dispute"
                      triggerClassName={buttonClass()}
                      hidden={{ order_id: order.id }}
                      confirmNote="A resolved dispute is final for the buyer and seller. Reopening starts a follow-up case with support, with the previous reason, on a fresh 3- and 21-business-day clock. The earlier case and its decision stay on record. Both parties are notified."
                      fields={[{ kind: "reason" }]}
                      submitLabel="Reopen"
                    />
                  }
                />
              )}
              <SettingRow
                className="px-0"
                title="Message parties"
                value="Both buyer and seller receive this as a notification from DRVN support."
                control={
                  <ActionDialog
                    action={adminMessageParties}
                    cannotUndo
                    title="Message both parties"
                    trigger="Message parties"
                    hidden={{ order_id: order.id }}
                    confirmNote="Both buyer and seller receive this as a notification from DRVN support. The full text is recorded in the audit log."
                    fields={[{ kind: "reason", label: "Message", placeholder: "e.g. We're reviewing this order; please upload photos of the damage." }]}
                    submitLabel="Send to both"
                  />
                }
              />
            </div>
          </Block>

          <Block as="section" aria-label="Fulfilment">
            <TileHead label="Fulfilment" />
            <KeyValueTable
              rows={[
                { label: "Items", value: items.map((i) => i.title ?? "Part").join(", ") || "—" },
                {
                  label: "Shipped",
                  value: order.shipped_at
                    ? [days(order.shipped_at), [order.carrier, order.tracking_number].filter(Boolean).join(" ")].filter(Boolean).join(" · ")
                    : "not yet",
                },
                { label: "Delivered", value: order.delivered_at ? days(order.delivered_at) : "not yet" },
                // Frozen at purchase (N6).
                ...(order.is_collection
                  ? [{ label: "Available by", value: dateOnly(order.available_by) }]
                  : [
                      { label: "Dispatch by", value: dateOnly(order.dispatch_by) },
                      {
                        label: "Latest delivery",
                        value: `${dateOnly(order.deliver_by)}${order.delivery_estimate_source === "fallback" ? " (fallback estimate)" : ""}`,
                      },
                    ]),
                // N95: one verified-proof record per delivered parcel.
                ...(proofsError ? [{ label: "Delivery proof", value: "Couldn't read. Reload to try again." }] : []),
                ...(proofs ?? []).map((proof) => ({
                  label: proof.verdict === "verified" ? "Delivery proof" : "Delivery proof — review",
                  value:
                    proof.verdict === "verified"
                      ? `Verified · carrier date ${dateOnly(proof.carrier_delivered_at)} · ${proof.destination_match} match${proof.signature_required ? ` · signed by ${proof.signed_by}` : ""}`
                      : proof.reasons.map((r) => PROOF_REASON_LABEL[r as ProofReason] ?? r).join("; "),
                })),
                {
                  label: "Ship to",
                  value: order.is_collection
                    ? "Collection"
                    : [order.ship_name, order.ship_city, order.ship_postcode].filter(Boolean).join(", ") || "—",
                },
              ]}
            />
          </Block>

          {/* ---------- Condition: purchased vs current ---------- */}
          {items.some((i) => i.conditionSnapshot || i.currentListing) &&
            items.map((item) => {
              const purchased = item.conditionSnapshot as ConditionSnapshot;
              const current: ConditionSnapshot = item.currentListing
                ? {
                    condition: item.currentListing.condition,
                    grade: item.currentListing.grade,
                    checklist: item.currentListing.checklist,
                    compatibility_notes: item.currentListing.compatibilityNotes,
                  }
                : null;
              if (!purchased && !current) return null;
              const changed = conditionMaterialDiff(purchased, current);
              const category = item.currentListing?.category;
              const subcategory = item.currentListing?.subcategory;
              return (
                <Block key={item.id} as="section" aria-label={`Condition — ${item.title ?? "Part"}`}>
                  <TileHead
                    names="item"
                    label={`Condition — ${item.title ?? "Part"}`}
                    end={changed && <Badge tone="warn">Changed since sale</Badge>}
                  />
                  <div className="mt-3 grid gap-4">
                    <ConditionSummary
                      snapshot={purchased}
                      category={category}
                      subcategory={subcategory}
                      label="Purchased (frozen at sale)"
                    />
                    {item.currentListing ? (
                      <ConditionSummary
                        snapshot={current}
                        category={category}
                        subcategory={subcategory}
                        label={`Current listing${item.currentListing.status !== "active" ? ` (${item.currentListing.status})` : ""}`}
                      />
                    ) : item.listingId ? (
                      <RowMeta>Listing no longer exists.</RowMeta>
                    ) : (
                      <RowMeta>Not linked to a listing.</RowMeta>
                    )}
                  </div>
                </Block>
              );
            })}

          {negotiationFailed ? (
            <Block as="section" aria-label="Negotiation">
              <TileHead label="Negotiation" />
              <RowMeta role="alert" className="mt-2">
                {originError
                  ? "Couldn't read whether this order came from an offer."
                  : "This order came from an offer, but its rounds couldn't be read."}{" "}
                Reload to try again before deciding anything that depends on who agreed to what.
              </RowMeta>
            </Block>
          ) : rounds?.length ? (
            <Block as="section" aria-label="Negotiation">
              <TileHead
                label={`Negotiation: ${rounds.length} round${rounds.length === 1 ? "" : "s"}${rounds.some((r) => r.actor_task_id) ? ", agent involved" : ""}`}
              />
              <RowList as="ol" className="mt-2">
                {rounds.map((r) => (
                  <OfferRound
                    key={r.round_no}
                    who={`${r.actor_role === "seller" ? "Seller" : r.actor_role === "buyer" ? "Buyer" : "System"}${r.actor_task_id ? "'s agent" : ""} · ${r.kind}${r.mandate_version != null ? ` · mandate v${r.mandate_version}` : ""}`}
                    amount={r.amount_cents != null ? formatPrice(r.amount_cents) : undefined}
                    when={dateTime(r.created_at)}
                    viaAgent={Boolean(r.actor_task_id)}
                  />
                ))}
              </RowList>
            </Block>
          ) : null}

          {/* ---------- Diagnostics timeline (§AF) ---------- */}
          <Block as="section" aria-label="Transaction timeline">
            <TileHead
              label="Transaction timeline"
              end={
                order.correlation_id ? (
                  <FactText title="Shared by every order in this checkout and stamped into the Stripe PaymentIntent metadata.">
                    correlation {order.correlation_id.slice(0, 8)}
                  </FactText>
                ) : null
              }
            />
            {timeline.length ? (
              <KeyValueTable
                rows={timeline.map((event) => ({
                  label: dayTimeSaid(event.at),
                  value: (
                    <>
                      <b>{event.label}</b>
                      {event.detail ? ` — ${event.detail}` : null} · {event.source}
                    </>
                  ),
                }))}
              />
            ) : (
              <RowMeta className="mt-2">No recorded events yet.</RowMeta>
            )}
          </Block>

          {/* ---------- Thread ---------- */}
          <Block as="section" aria-label="Order thread">
            <TileHead label="Order thread" />
            {messages.length ? (
              <KeyValueTable
                rows={messages.map((m) => ({
                  label: `${m.senderId === order.buyer_id ? "Buyer" : m.senderId === order.seller_id ? "Seller" : "System"} · ${dayTimeSaid(m.createdAt)}`,
                  value: m.body,
                }))}
              />
            ) : (
              <RowMeta className="mt-2">No messages on this order.</RowMeta>
            )}
          </Block>

          {/* ---------- Prior admin actions ---------- */}
          <Block as="section" aria-label="Audit trail">
            <TileHead
              label="Admin actions on this order"
              end={
                <ActionDialog
                  action={adminAddNote}
                  cannotUndo
                  title="Internal note"
                  trigger="Add note"
                  hidden={{ subject_type: "order", subject_id: order.id, order_id: order.id }}
                  confirmNote="Internal only — lands in the audit trail below and the audit log, visible to admins alone."
                  fields={[{ kind: "reason", label: "Note", placeholder: "What the next admin needs to know" }]}
                  submitLabel="Record note"
                />
              }
            />
            {audit.length ? (
              <KeyValueTable
                rows={audit.map((a) => ({
                  label: dayTimeSaid(a.created_at),
                  value: (
                    <>
                      <b>{a.action}</b> — “{a.reason}”
                    </>
                  ),
                }))}
              />
            ) : (
              <RowMeta className="mt-2">None. Anything done here is recorded permanently.</RowMeta>
            )}
          </Block>
        </div>

        {/* Beside it on a computer, under it on a phone: the money and the people. */}
        <div className="grid grid-cols-1 content-start gap-6">
          <Block as="section" aria-label="Money state">
            <TileHead label="Money" />
            <KeyValueTable
              rows={[
                { label: "Charged", value: payment ? formatPrice(payment.amount_cents) : "—" },
                { label: "Payment ref", value: payment?.provider_reference ?? "—" },
                { label: "Transferred to seller", value: transferredValue(order, transferIntent) },
                { label: "Platform fee", value: formatPrice(order.platform_fee_cents) },
                {
                  label: "Refunded",
                  value:
                    order.refunded_cents > 0
                      ? `${formatPrice(order.refunded_cents)} (fee share ${formatPrice(order.platform_fee_refunded_cents)})`
                      : "—",
                },
                ...(order.refund_offer_cents
                  ? [
                      {
                        label: "Seller's refund offer",
                        value: `${formatPrice(order.refund_offer_cents)}${order.refund_offered_at ? ` · ${days(order.refund_offered_at)}` : ""} — awaiting buyer`,
                      },
                    ]
                  : []),
                ...(disputed && order.dispute_respond_by
                  ? [
                      {
                        label: "Case clock",
                        value: `Seller by ${dateOnly(order.dispute_respond_by)} · escalation closes ${dateOnly(order.dispute_escalate_until)}`,
                      },
                    ]
                  : []),
                ...(order.refund_offer_expires_at && order.refund_offer_cents
                  ? [{ label: "Offer expires", value: dateTime(order.refund_offer_expires_at) }]
                  : []),
                ...(historyError ? [{ label: "Dispute history", value: "Couldn't read. Reload to try again." }] : []),
                ...((disputeHistory ?? []).length
                  ? [
                      {
                        label: "Dispute history",
                        value: (disputeHistory ?? [])
                          .map((h) =>
                            h.event === "reopened"
                              ? `Reopened by support ${days(h.created_at)}${h.note ? ` — ${h.note}` : ""}`
                              : `${h.kind === "chargeback" ? "Bank chargeback" : (h.category ?? "other").replaceAll("_", " ")} — ${(h.outcome ?? "closed").replaceAll("_", " ")} ${days(h.resolved_at)}`
                          )
                          .join(" · "),
                      },
                    ]
                  : []),
                ...(order.dispute_outcome
                  ? [
                      {
                        label: "Dispute outcome",
                        value: `${order.dispute_outcome.replace(/_/g, " ")}${order.dispute_resolved_at ? ` · ${days(order.dispute_resolved_at)}` : ""}`,
                      },
                    ]
                  : []),
              ]}
            />
          </Block>

          <Block as="section" aria-label="The people">
            <TileHead label="The people" />
            <KeyValueTable
              rows={[
                {
                  label: "Buyer",
                  value: buyer
                    ? person(buyer, `${plural(buyer.orderCount, "order")} · ${plural(buyer.disputeCount, "dispute")}`)
                    : "Account deleted",
                },
                {
                  label: "Seller",
                  value: seller
                    ? person(
                        seller,
                        `${plural(seller.salesCount, "sale")} · ${plural(seller.disputeCount, "dispute")} · ${seller.payoutsEnabled ? "payouts enabled" : "payouts not enabled"}`,
                      )
                    : "Account deleted",
                },
              ]}
            />
          </Block>
        </div>
      </Deck>
    </>
  );
}
