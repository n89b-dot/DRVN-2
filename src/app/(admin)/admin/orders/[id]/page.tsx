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
  PageSub,
  PhotoGrid,
  PhotoTile,
  RowList,
  RowMeta,
  RowTitle,
  SectionLabel,
  TextLink,
  TileHead,
} from "@/components/ui";
import { ConditionSummary, conditionMaterialDiff, type ConditionSnapshot } from "@/components/condition-summary";
import {
  adminAddNote,
  adminForceRefund,
  adminMessageParties,
  adminReopenDispute,
  adminResolveForSeller,
} from "@/lib/admin/actions";
import { PROOF_REASON_LABEL, type ProofReason } from "@/lib/shipping/delivery-proof";
import { OfferRound } from "@/components/commerce";
import { getOrderDetail } from "@/lib/admin/queries";
import { adminReadClient } from "@/lib/admin/guard";
import { ORDER_STATUS_TONE } from "@/lib/admin/presentation";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { cx, isPersonStub, personLabel, plural } from "@/lib/format";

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

function dateOnly(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: "UTC" }) : "—";
}

function dateTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" }) : "—";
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
  const admin = await adminReadClient();
  const { data: originOffer } = await admin.from("orders").select("origin_offer_id").eq("id", id).maybeSingle();
  const { data: rounds } = originOffer?.origin_offer_id
    ? await admin
        .from("offer_rounds")
        .select("round_no, actor_role, kind, amount_cents, created_at, actor_task_id, mandate_version")
        .eq("offer_id", originOffer.origin_offer_id)
        .order("round_no")
    : { data: null };

  // N91/N95 (20261107210300): every closed case and reopen, and the
  // verified-proof record of each delivered parcel. Gated console reads.
  const [{ data: disputeHistory }, { data: proofs }] = await Promise.all([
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
  const resolvedInApp = (disputeHistory ?? []).some((h) => h.event === "resolved" && h.kind === "in_app");

  const refundable = order.total_cents - order.refunded_cents;
  const disputed = order.status === "disputed";
  const reopenable =
    !disputed && resolvedInApp && ["paid", "shipped", "delivered", "completed"].includes(order.status);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mt-2">
        <TextLink href="/admin/orders">
          ← Orders
        </TextLink>
      </nav>

      <PageHead reveal>
        <div className="flex flex-wrap items-baseline gap-3">
          <h1>{items[0]?.title ?? `Order ${order.id.slice(0, 8)}`}</h1>
          {/* Same exception-first rule as the orders table: nominal states are
              plain text, only actionable ones get a chip. */}
          {ORDER_STATUS_TONE[order.status] ? (
            <Badge tone={ORDER_STATUS_TONE[order.status]}>{(order.status.charAt(0).toUpperCase() + order.status.slice(1)).replace("_", " ")}</Badge>
          ) : (
            <span className="status-plain">{order.status.replace("_", " ")}</span>
          )}
        </div>
        <PageSub>
          {order.id} · placed {days(order.created_at)} · {formatPrice(order.total_cents)}
        </PageSub>
      </PageHead>

      {disputed && (
        <Alert
          tone="live"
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
                <PhotoGrid className="!mt-1">
                  {evidence.map((e) => (
                    <PhotoTile key={e.id} href={e.url} title={e.note ?? undefined}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={e.url} alt={e.note ?? "Dispute evidence"} className="h-full w-full object-cover" />
                    </PhotoTile>
                  ))}
                </PhotoGrid>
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
        {/* ---------- Money ---------- */}
        <Block as="section" aria-label="Money state">
          <SectionLabel>Money</SectionLabel>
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
          <div className="mt-4 flex flex-wrap gap-2">
            {refundable > 0 && payment?.provider_reference ? (
              <ActionDialog
                action={adminForceRefund}
                cannotUndo
                title="Force refund"
                trigger={disputed ? "Force refund" : "Refund order"}
                triggerClassName={buttonClass("live")}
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
            ) : (
              <Badge tone="spent">
                {payment?.provider_reference ? "Fully refunded" : "No captured payment"}
              </Badge>
            )}
            {disputed && (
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
            )}
            {reopenable && (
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
            )}
          </div>
        </Block>

        {/* ---------- Fulfilment ---------- */}
        <Block as="section" aria-label="Fulfilment">
          <SectionLabel>Fulfilment</SectionLabel>
          <KeyValueTable
            rows={[
              { label: "Items", value: items.map((i) => i.title ?? "Part").join(", ") || "—" },
              {
                label: "Shipped",
                value: order.shipped_at
                  ? `${days(order.shipped_at)} · ${[order.carrier, order.tracking_number].filter(Boolean).join(" ")}`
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

        {/* ---------- Parties ---------- */}
        <Block as="section" aria-label="Buyer">
          <SectionLabel>Buyer</SectionLabel>
          {buyer ? (
            <>
              <RowTitle>
                <Link
                  href={`/admin/users/${buyer.id}`}
                  className={cx("hover:text-live", isPersonStub(buyer) && "person--stub")}
                >
                  {personLabel(buyer)}
                </Link>
                {buyer.suspendedAt && <Badge tone="danger" className="ml-2">Suspended</Badge>}
              </RowTitle>
              <RowMeta className="mt-1">
                {plural(buyer.orderCount, "order")} · {plural(buyer.disputeCount, "dispute")}
              </RowMeta>
            </>
          ) : (
            <RowMeta>Account deleted</RowMeta>
          )}
        </Block>

        <Block as="section" aria-label="Seller">
          <SectionLabel>Seller</SectionLabel>
          {seller ? (
            <>
              <RowTitle>
                <Link
                  href={`/admin/users/${seller.id}`}
                  className={cx("hover:text-live", isPersonStub(seller) && "person--stub")}
                >
                  {personLabel(seller)}
                </Link>
                {seller.suspendedAt && <Badge tone="danger" className="ml-2">Suspended</Badge>}
              </RowTitle>
              <RowMeta className="mt-1">
                {plural(seller.salesCount, "sale")} · {plural(seller.disputeCount, "dispute")} ·{" "}
                {seller.payoutsEnabled ? "payouts enabled" : "payouts NOT enabled"}
              </RowMeta>
            </>
          ) : (
            <RowMeta>Account deleted</RowMeta>
          )}
        </Block>
      </Deck>

      {/* ---------- Condition: purchased vs current ---------- */}
      {items.some((i) => i.conditionSnapshot || i.currentListing) && (
        <section aria-label="Condition comparison" className="mb-8">
          <SectionLabel>Condition — purchased vs current</SectionLabel>
          <Deck layout="split" className="mt-2">
            {items.map((item) => {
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
                <Block key={item.id} role="group" aria-label={item.title ?? "Item"}>
                  <TileHead
                    names="item"
                    label={item.title ?? "Part"}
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
          </Deck>
        </section>
      )}

      {rounds?.length ? (
        <section aria-label="Negotiation" className="mb-8">
          <SectionLabel>
            Negotiation ({rounds.length} round{rounds.length === 1 ? "" : "s"}
            {rounds.some((r) => r.actor_task_id) ? ", agent involved" : ""})
          </SectionLabel>
          <RowList as="ol">
            {rounds.map((r) => (
              <OfferRound
                key={r.round_no}
                who={`${r.actor_role === "seller" ? "Seller" : r.actor_role === "buyer" ? "Buyer" : "System"}${r.actor_task_id ? "'s agent" : ""} · ${r.kind}${r.mandate_version != null ? ` · mandate v${r.mandate_version}` : ""}`}
                amount={r.amount_cents != null ? formatPrice(r.amount_cents) : undefined}
                when={new Date(r.created_at).toLocaleString()}
                viaAgent={Boolean(r.actor_task_id)}
              />
            ))}
          </RowList>
        </section>
      ) : null}

      {/* ---------- Diagnostics timeline (§AF) ---------- */}
      <section aria-label="Transaction timeline" className="mb-8">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <SectionLabel className="!mb-0">Transaction timeline ({timeline.length})</SectionLabel>
          {order.correlation_id ? (
            <FactText title="Shared by every order in this checkout and stamped into the Stripe PaymentIntent metadata.">
              correlation {order.correlation_id.slice(0, 8)}
            </FactText>
          ) : null}
        </div>
        {timeline.length ? (
          <RowList>
            {timeline.map((event, index) => (
              <div key={`${event.at}-${event.label}-${index}`} className="jobrow">
                <RowMeta>
                  {new Date(event.at).toLocaleString()} · {event.source}
                </RowMeta>
                <p className="mt-0.5 text-body">
                  {event.label}
                  {event.detail ? <span className="text-dim"> — {event.detail}</span> : null}
                </p>
              </div>
            ))}
          </RowList>
        ) : (
          <RowMeta className="mt-2">No recorded events yet.</RowMeta>
        )}
      </section>

      {/* ---------- Thread ---------- */}
      <section aria-label="Order thread" className="mb-8">
        <SectionLabel>Order thread ({messages.length})</SectionLabel>
        {messages.length ? (
          <RowList>
            {messages.map((m) => (
              <div key={m.id} className="jobrow">
                <RowMeta>
                  {m.senderId === order.buyer_id ? "Buyer" : m.senderId === order.seller_id ? "Seller" : "System"} ·{" "}
                  {new Date(m.createdAt).toLocaleString()}
                </RowMeta>
                <p className="mt-0.5 text-body">{m.body}</p>
              </div>
            ))}
          </RowList>
        ) : (
          <RowMeta className="mt-2">No messages on this order.</RowMeta>
        )}
      </section>

      {/* ---------- Prior admin actions ---------- */}
      <section aria-label="Audit trail">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <SectionLabel className="!mb-0">Admin actions on this order</SectionLabel>
          <span className="flex gap-2">
            <ActionDialog
              action={adminAddNote}
              cannotUndo
              title="Internal note"
              trigger="Add note"
              triggerClassName={buttonClass("quiet")}
              hidden={{ subject_type: "order", subject_id: order.id, order_id: order.id }}
              confirmNote="Internal only — lands in the audit trail below and the audit log, visible to admins alone."
              fields={[{ kind: "reason", label: "Note", placeholder: "What the next admin needs to know" }]}
              submitLabel="Record note"
            />
            <ActionDialog
              action={adminMessageParties}
              cannotUndo
              title="Message both parties"
              trigger="Message parties"
              triggerClassName={buttonClass("quiet")}
              hidden={{ order_id: order.id }}
              confirmNote="Both buyer and seller receive this as a notification from DRVN support. The full text is recorded in the audit log."
              fields={[{ kind: "reason", label: "Message", placeholder: "e.g. We're reviewing this order; please upload photos of the damage." }]}
              submitLabel="Send to both"
            />
          </span>
        </div>
        {audit.length ? (
          <RowList>
            {audit.map((a) => (
              <div key={a.id} className="jobrow">
                <RowMeta>
                  {a.action} · {new Date(a.created_at).toLocaleString()}
                </RowMeta>
                <p className="mt-0.5 text-body">“{a.reason}”</p>
              </div>
            ))}
          </RowList>
        ) : (
          <RowMeta className="mt-2">None. Anything done here is recorded permanently.</RowMeta>
        )}
      </section>
    </>
  );
}
