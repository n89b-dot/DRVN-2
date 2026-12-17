
import { waitingAfterFirst } from "../waiting";
import {
  adminCancelCarryPayout,
  adminReplayWebhookEvent,
  adminReleaseUncreatedPayment,
  adminReplaceFailedRefund,
  adminResolveRecovery,
  adminRetryRefund,
  adminRetryDisputeRecovery,
  adminRetryCarryPayout,
  adminRetryTransfer,
  adminRunTransferWorker,
} from "@/lib/admin/actions";
import { payoutAlertTone, refundTone, transferTone, type AdminTone } from "@/lib/admin/presentation";
import { getPaymentsOps } from "@/lib/admin/queries";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { dateSaid, dayTimeSaid, personLabel } from "@/lib/format";

import { ActionDialog } from "../_components/action-dialog";
import { ConsoleEmpty } from "../_components/console-empty";
import { PayloadViewer } from "../_components/payload-viewer";
import { StatusChip, type StatusTone } from "@/components/commerce";
import {
  DataTable,
  Disclosure,
  FactText,
  ObjectRow,
  PageHead,
  PageSub,
  RowList,
  RowMeta,
  SearchField,
  SectionLabel,
  Statement,
  TextLink,
} from "@/components/ui";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  reversal_failed: "Reversal failed — reclaim from seller",
  refund_failed: "Refund failed",
  partial_refund_unattributed: "Partial refund needs attribution",
  transfer_after_refund: "Transfer landed after refund",
  capture_unresolved: "Captured payment needs reconciliation",
  transfer_unresolved: "Seller transfer needs reconciliation",
  refund_lifecycle_unresolved: "Refund status needs reconciliation",
  refund_late_failure: "Refund failed after settlement",
  negative_balance: "Seller owes the platform",
  ledger_discrepancy: "Ledger disagrees with Stripe",
};

const INTENT_LABEL: Record<string, string> = {
  holding: "Holding (clearing window)",
  ready: "Ready for transfer",
  processing: "Processing",
  blocked_unpayable: "Seller not payable — stuck",
  failed: "Transfer failed",
};

/** A money state's dot: red stuck or failed, amber due, grey otherwise. The word stays in ink. */
function dot(tone: AdminTone | null): StatusTone {
  return tone === "danger" || tone === "live" ? "danger" : tone === "warn" ? "warn" : "quiet";
}

function sentence(word: string): string {
  const said = word.replaceAll("_", " ");
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/**
 * A section's empty list. The all-clear words ("Nothing open") only when the
 * queue holds none; when it holds some but a search leaves no rows, it says
 * nothing matches, with a way back to every row. A search looks only within
 * the rows the list read (`searched`): when that is fewer than the queue
 * holds, it says so, and what finds any of them (`findsAny`: a full order
 * id, unless the queue says otherwise).
 */
function QueueEmpty({
  total,
  searched,
  q,
  title,
  body,
  findsAny = "A full order id finds any of them.",
}: {
  total: number;
  searched?: number;
  q?: string;
  title: string;
  body: string;
  findsAny?: string;
}) {
  if (total > 0) {
    return q ? (
      <ConsoleEmpty
        className="mt-2"
        title="Nothing matches"
        body={
          searched != null && searched < total
            ? `Only ${searched} of the ${total} here were searched, and none matches “${q}”. ${findsAny}`
            : `None of the ${total} here matches “${q}”.`
        }
        actionHref="/admin/payments"
        actionLabel="Clear the search"
      />
    ) : (
      <ConsoleEmpty className="mt-2" title="None could be listed" body={`${total} are here, but none came back. Reload to try again.`} />
    );
  }
  return <ConsoleEmpty className="mt-2" title={title} body={body} />;
}

/**
 * The money nobody would otherwise look for: open recovery cases (failed
 * reversals, unattributed partials), transfers that can't move (sellers who
 * sold before onboarding), and the webhook event stream. Every open row here
 * is a real amount in the wrong place.
 */
export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const ops = await getPaymentsOps({ query: q });
  const openRecoveries = ops.recoveries.filter((r) => r.status === "open");
  const closedRecoveries = ops.recoveries.filter((r) => r.status !== "open");

  // What needs a person, from each queue's own count (the lists stop at 100
  // and a search narrows them), each left out at zero: "Nothing is stuck."
  // only when every one is.
  const stuck = [
    ops.openRecoveryTotal > 0 ? `${ops.openRecoveryTotal} recovery ${ops.openRecoveryTotal === 1 ? "case" : "cases"} open` : null,
    ops.totals.stuckTransfers > 0 ? `${ops.totals.stuckTransfers} ${ops.totals.stuckTransfers === 1 ? "payout" : "payouts"} stuck` : null,
    ops.totals.stuckCarryPayouts > 0
      ? `${ops.totals.stuckCarryPayouts} seller credit ${ops.totals.stuckCarryPayouts === 1 ? "payout" : "payouts"} given up on`
      : null,
    ops.totals.failingRefunds > 0 ? `${ops.totals.failingRefunds} ${ops.totals.failingRefunds === 1 ? "refund" : "refunds"} failed` : null,
  ].filter((phrase): phrase is string => phrase !== null);
  /** ", 40 shown" when a list shows fewer than its queue holds. */
  const shown = (total: number, count: number) => (count < total ? `, ${count} shown` : "");

  return (
    <>
      <PageHead reveal eyebrow="Payments">
        <Statement size="s">
          {stuck.length > 0 ? (
            <>
              <strong>{stuck[0]}</strong>
              {waitingAfterFirst(stuck)}.
            </>
          ) : (
            <>
              <strong>Nothing</strong> is stuck.
            </>
          )}
        </Statement>
        <PageSub keep>
          Recovery cases need an audited resolution. Late refund failures require verified seller recredit and a settled replacement buyer refund before they can close.
        </PageSub>
      </PageHead>

      <form method="get" className="mb-6" role="search">
        <SearchField label="Search payments ops" defaultValue={q ?? ""} placeholder="Order id, part title, or seller…" />
      </form>

      <section aria-label="Recovery cases" className="mb-8">
        <SectionLabel>
          Recovery cases: {ops.openRecoveryTotal} open
          {shown(ops.openRecoveryTotal, openRecoveries.length)}
        </SectionLabel>
        {openRecoveries.length ? (
          <RowList>
            {openRecoveries.map((r) => (
              <ObjectRow
                key={r.id}
                testId="recovery-case"
                actionsUnder
                title={KIND_LABEL[r.kind] ?? r.kind}
                meta={
                  <>
                    {r.order_id ? <TextLink href={`/admin/orders/${r.order_id}`}>{r.orderTitle} →</TextLink> : "No order attributed"}
                    {" · "}
                    {dayTimeSaid(r.created_at)}
                  </>
                }
                actions={r.amount_cents != null ? <FactText className="font-semibold">{formatPrice(r.amount_cents)}</FactText> : undefined}
              >
                {r.detail && <RowMeta className="mt-1">{r.detail}</RowMeta>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.kind === "refund_late_failure" && <ActionDialog
                    action={adminReplaceFailedRefund}
                    cannotUndo
                    title="Replace failed buyer refund"
                    trigger="Replace refund"
                    hidden={{recovery_id: r.id}}
                    confirmNote="This sends the failed refund amount to the buyer again. Verify any seller repayment first. Repeated submissions resume the recorded replacement; the case remains open until settlement is confirmed."
                    fields={[
                      {kind: "text", name: "recredit_transfer_reference", label: "Seller recredit transfer ID", hint: "Required for a positive seller obligation unless already verified."},
                      {kind: "reason", name: "note", label: "Reason for replacement"},
                    ]}
                    submitLabel="Issue replacement refund"
                  />}
                  {r.kind === "refund_failed" && r.status === "open" && (
                    // 20261223090000: the card provider's refusals stop an
                    // order's automatic refund; staff fix the cause, then
                    // ask for it again here.
                    <ActionDialog
                      action={adminRetryRefund}
                      title="Try the refund again"
                      trigger="Try again"
                      hidden={{ recovery_id: r.id, order_id: r.order_id ?? "" }}
                      confirmNote="The buyer is still owed this refund. Fix what the card provider refused first. The order's automatic refund then runs again on the next pass; if it is refused again, this case says so. It stays open until the refund goes through. This is the only way to have it tried again: closing the case never does."
                      fields={[{ kind: "reason", name: "note", label: "What was fixed" }]}
                      submitLabel="Try again"
                    />
                  )}
                  {r.status === "open" && r.paymentRequest && (
                    // Round 9: a checkout whose payment was never created.
                    // Only staff's check in Stripe can say so; an empty
                    // search alone never releases it.
                    <ActionDialog
                      action={adminReleaseUncreatedPayment}
                      cannotUndo
                      title="Nothing was charged: release the checkout"
                      trigger="Release checkout"
                      hidden={{ recovery_id: r.id }}
                      confirmNote={`Search Stripe's payments for metadata correlation_id ${r.paymentRequest.correlationId} (checkout began ${dayTimeSaid(r.paymentRequest.createdAt)}, ${r.paymentRequest.totalCents != null ? formatPrice(r.paymentRequest.totalCents) : "amount unknown"}, ${r.paymentRequest.orderCount === 1 ? "1 order" : `${r.paymentRequest.orderCount} orders`}). Only if there is no payment: this refuses the checkout, puts its parts back on sale and closes this case. It can't be done until 24 hours after the checkout began, and never for a checkout Stripe has a payment for.`}
                      fields={[{ kind: "reason", name: "note", label: "What you checked in Stripe" }]}
                      submitLabel="Release checkout"
                    />
                  )}
                  {r.recovery_key?.startsWith("stripe:dispute:") ? (
                    // #108: a chargeback held for review closes through its
                    // journal, or the seller's payout stays frozen.
                    <ActionDialog
                      action={adminRetryDisputeRecovery}
                      title="Retry this chargeback"
                      trigger="Retry"
                      hidden={{ recovery_id: r.id }}
                      confirmNote={`Chargeback ${r.recovery_key.slice("stripe:dispute:".length)} on ${r.order_id ? r.orderTitle : "orders not yet attributed"}, ${r.amount_cents != null ? formatPrice(r.amount_cents) : "amount unknown"}. Replays the Stripe event that held it (or the newest since) through the normal handling, which checks it against the payment again. If it still doesn't match, it stays held for review. A chargeback already settled before the hold can't be retried. Nothing is decided by hand.`}
                      fields={[{ kind: "reason", placeholder: "e.g. The payment record was corrected" }]}
                      submitLabel="Retry"
                    />
                  ) : r.paymentRequest ? null : (
                  // A checkout's case whose payment request is unresolved
                  // closes only by releasing it (above) or once its payment
                  // is found; the database refuses any other close.
                  <ActionDialog
                    action={adminResolveRecovery}
                    cannotUndo
                    title="Close recovery case"
                    trigger="Close case"
                    hidden={{ recovery_id: r.id }}
                    confirmNote={r.kind === "refund_late_failure" ? "Seller repayment alone does not settle this case. The replacement buyer refund must also be completed and linked to the failed refund." : r.kind === "refund_failed" ? "Close this only once a person has dealt with the refund, for example by refunding the buyer another way. Closing it starts nothing again by itself: automatic attempts stay stopped. To have the refund tried again, use Try again instead. The case on the order itself still has to be resolved there." : "Recovered = the money is back where it belongs. Written off = the platform absorbs it, on record."}
                    fields={[
                      ...(r.kind === "refund_late_failure" ? [{kind: "text" as const, name: "recredit_transfer_reference", label: "Seller recredit transfer ID", hint: "Required when the seller is owed a recredit. DRVN verifies the amount, recipient and refund identity with Stripe."}] : []),
                      {
                        kind: "select",
                        name: "outcome",
                        label: "Outcome",
                        // Never answered by default: an operator chooses
                        // recovered or written off, or the form won't submit.
                        placeholder: "Choose an outcome",
                        options: [
                          { value: "recovered", label: "Recovered" },
                          { value: "written_off", label: "Written off" },
                        ],
                      },
                      { kind: "reason", name: "note", label: "What happened" },
                    ]}
                    submitLabel="Close case"
                  />
                  )}
                </div>
              </ObjectRow>
            ))}
          </RowList>
        ) : (
          <QueueEmpty
            total={ops.openRecoveryTotal}
            searched={ops.searched.recoveries}
            q={q}
            title="Nothing open"
            body="Failed reversals and refunds land here."
          />
        )}
        {closedRecoveries.length > 0 && (
          <Disclosure
            className="mt-3"
            summary={`${closedRecoveries.length} closed case${closedRecoveries.length === 1 ? "" : "s"}`}
          >
            <RowList className="mt-2">
              {closedRecoveries.map((r) => (
                <ObjectRow
                  key={r.id}
                  actionsUnder
                  title={KIND_LABEL[r.kind] ?? r.kind}
                  meta={`“${r.resolution_note}”`}
                  actions={
                    <>
                      {r.amount_cents != null ? <FactText>{formatPrice(r.amount_cents)}</FactText> : null}{" "}
                      <StatusChip tone={r.status === "recovered" ? "ok" : "quiet"}>{sentence(r.status)}</StatusChip>
                    </>
                  }
                />
              ))}
            </RowList>
          </Disclosure>
        )}
      </section>

      <section aria-label="Transfer pipeline" className="mb-8">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <SectionLabel className="!mb-0">Transfer pipeline: {ops.totals.pipeline}
            {shown(ops.totals.pipeline, ops.stuckIntents.length)}
          </SectionLabel>
          <ActionDialog
            action={adminRunTransferWorker}
            title="Run background money jobs"
            trigger="Run worker now"
            hidden={{}}
            confirmNote="Runs the scheduled money pass now: payouts, expired holds, refunds, returns, disputes, alerts and receipts. Safe to repeat: one transfer per order, ever."
            fields={[{ kind: "reason", placeholder: "e.g. seller finished onboarding, paying out stuck funds" }]}
            submitLabel="Run worker"
          />
        </div>
        <DataTable
          caption="Payouts held or stuck"
          captionHidden
          rows={ops.stuckIntents}
          rowKey={(i) => i.order_id}
          empty={
            <QueueEmpty
              total={ops.totals.pipeline}
              searched={ops.searched.intents}
              q={q}
              title="No held or stuck transfers"
              body="Sellers who sold before finishing payout onboarding appear here instead of vanishing into an error log."
            />
          }
          columns={[
            {
              key: "order",
              head: "Order",
              cell: (i) => (
                <>
                  <TextLink href={`/admin/orders/${i.order_id}`}>{i.orderTitle}</TextLink>
                  <RowMeta>{i.order_id.slice(0, 8)}</RowMeta>
                </>
              ),
            },
            { key: "seller", head: "Seller", cell: (i) => personLabel(i.seller) },
            { key: "owed", head: "Net owed", numeric: true, cell: (i) => formatPrice(i.amount_cents) },
            {
              key: "state",
              head: "State",
              cell: (i) => (
                <>
                  <StatusChip tone={dot(transferTone(i.status))}>{INTENT_LABEL[i.status] ?? sentence(i.status)}</StatusChip>
                  {i.last_error && <RowMeta>{i.last_error}</RowMeta>}
                </>
              ),
            },
            {
              key: "available",
              head: "Available",
              dim: true,
              cell: (i) => (i.available_at ? dateSaid(i.available_at) : "on delivery"),
            },
          ]}
          action={(i) =>
            i.status === "failed" && i.attempts >= 8 ? (
              <ActionDialog
                action={adminRetryTransfer}
                title="Retry seller payout"
                trigger="Retry payout"
                hidden={{ order_id: i.order_id }}
                confirmNote={
                  i.provider_call_may_have_occurred
                    ? "Puts the payout back in the queue with its attempts reset. Stripe may already hold this transfer; the worker looks it up first and records it rather than sending again. Every payout rule still applies, and the recovery case stays open until you close it."
                    : "Puts the payout back in the queue with its attempts reset. Every payout rule still applies; it fails back here if the cause remains. The recovery case stays open until you close it."
                }
                fields={[{ kind: "reason", placeholder: "e.g. Stripe outage over, seller fixed their account" }]}
                submitLabel="Queue again"
              />
            ) : null
          }
        />
      </section>

      <section aria-label="Seller credit payouts" className="mb-8">
        <SectionLabel>
          Seller credit payouts stuck: {ops.totals.stuckCarryPayouts}
          {shown(ops.totals.stuckCarryPayouts, ops.stuckCarryPayouts.length)}
        </SectionLabel>
        {ops.stuckCarryPayouts.length ? (
          <RowList>
            {ops.stuckCarryPayouts.map((p) => (
              <ObjectRow
                key={p.id}
                title={
                  <>
                    {personLabel(p.seller)}
                    {" · "}
                    <FactText>{formatPrice(p.amount_cents)}</FactText>
                  </>
                }
                meta={
                  <>
                    {p.attempts} attempt{p.attempts === 1 ? "" : "s"} · since {dateSaid(p.created_at)} ·{" "}
                    {p.provider_call_may_have_occurred ? "Stripe may have been called" : "nothing sent"} · payout {p.id}
                    {p.last_error && <span className="mt-0.5 block">{p.last_error}</span>}
                  </>
                }
                actions={
                  <>
                    <ActionDialog
                      action={adminRetryCarryPayout}
                      title="Retry seller credit payout"
                      trigger="Retry"
                      hidden={{ payout_id: p.id }}
                      confirmNote={
                        p.provider_call_may_have_occurred
                          ? `Puts the payout back in the queue. Stripe may already hold a transfer in group carry-payout:${p.id}; the worker looks it up first and completes rather than sends again.`
                          : "Puts the payout back in the queue with its attempts reset. The next worker pass sends it; it fails back here if the cause remains."
                      }
                      fields={[{ kind: "reason", placeholder: "e.g. platform balance topped up, seller finished onboarding" }]}
                      submitLabel="Queue again"
                    />
                    <ActionDialog
                      action={adminCancelCarryPayout}
                      cannotUndo
                      title="Cancel seller credit payout"
                      trigger="Cancel"
                      triggerDisabled={p.provider_call_may_have_occurred}
                      hidden={{ payout_id: p.id }}
                      confirmNote={`Ends this payout and puts ${formatPrice(p.amount_cents)} back on the seller's credit balance, where the next payout run or transfer collects it. Only possible while nothing was sent to Stripe.`}
                      fields={[{ kind: "reason", placeholder: "e.g. account closing, credit to be settled on the next transfer" }]}
                      submitLabel="Cancel payout"
                    />
                  </>
                }
              />
            ))}
          </RowList>
        ) : (
          <QueueEmpty
            total={ops.totals.stuckCarryPayouts}
            searched={ops.searched.carry}
            q={q}
            findsAny="These have no order: a payout's full id, as its alert gives it, or the seller's id finds any of them."
            title="No stuck credit payouts"
            body="A seller credit the worker gave up paying out lands here with Retry and Cancel, not only an alert."
          />
        )}
      </section>

      <section aria-label="Refund operations" className="mb-8">
        <DataTable
          caption={`Refund operations: ${ops.totals.refundOps} not completed${shown(ops.totals.refundOps, ops.refundOps.length)}`}
          rows={ops.refundOps}
          rowKey={(r) => r.id}
          empty={
            <>
              <SectionLabel>
                Refund operations: {ops.totals.refundOps} not completed{shown(ops.totals.refundOps, ops.refundOps.length)}
              </SectionLabel>
              <QueueEmpty
                total={ops.totals.refundOps}
                searched={ops.searched.refundOps}
                q={q}
                title="No refund operations in flight"
                body="Every refund is recorded step by step, so anything a crash abandons appears here and the next worker pass resumes it."
              />
            </>
          }
          columns={[
            {
              key: "order",
              head: "Order",
              cell: (r) => (
                <>
                  <TextLink href={`/admin/orders/${r.order_id}`}>{r.orderTitle}</TextLink>
                  <RowMeta>{r.id.slice(0, 8)}</RowMeta>
                </>
              ),
            },
            { key: "amount", head: "Amount", numeric: true, cell: (r) => formatPrice(r.amount_cents) },
            {
              key: "state",
              head: "State",
              cell: (r) => (
                <>
                  <StatusChip tone={dot(refundTone(r.status))}>{sentence(r.status)}</StatusChip>
                  {r.attempts > 0 && <RowMeta>attempt {r.attempts}</RowMeta>}
                </>
              ),
            },
            { key: "by", head: "Requested by", dim: true, cell: (r) => r.requested_by },
            { key: "error", head: "Last error", dim: true, cell: (r) => r.last_error ?? "—" },
          ]}
        />
      </section>

      <section aria-label="Alert delivery" className="mb-8">
        <SectionLabel>
          Alert delivery backlog: {ops.totals.alertBacklog}
          {shown(ops.totals.alertBacklog, ops.alertBacklog.length)}
        </SectionLabel>
        {ops.alertBacklog.length ? (
          <RowList>
            {ops.alertBacklog.map((alertRow) => (
              <ObjectRow
                key={alertRow.id}
                actionsUnder
                title={alertRow.title}
                meta={
                  <>
                    {alertRow.kind} · {dayTimeSaid(alertRow.created_at)}
                    {alertRow.attempts > 0 ? ` · ${alertRow.attempts} attempts` : ""}
                    {alertRow.status === "disabled" ? " · ADMIN_ALERT_WEBHOOK_URL was unset when this was raised" : ""}
                    {alertRow.last_error ? ` — ${alertRow.last_error}` : ""}
                  </>
                }
                actions={<StatusChip tone={dot(payoutAlertTone(alertRow.status))}>{sentence(alertRow.status)}</StatusChip>}
              />
            ))}
          </RowList>
        ) : (
          <QueueEmpty
            total={ops.totals.alertBacklog}
            q={q}
            title="Nothing undelivered"
            body="Every alert is kept until it is delivered: a failed delivery is retried, with a growing wait, here."
          />
        )}
      </section>

      <section aria-label="Webhook events">
        <SectionLabel>Webhook events — not yet applied first, then recent</SectionLabel>
        {ops.recentEvents.length ? (
          <RowList>
            {ops.recentEvents.map((e) => (
              <ObjectRow
                key={e.id}
                actionsUnder
                title={<FactText>{e.type}</FactText>}
                meta={
                  <>
                    {dayTimeSaid(e.receivedAt)} ·{" "}
                    {e.processedAt
                      ? "processed"
                      : e.failedAttempts > 0
                        ? `not applied · ${e.failedAttempts} failed ${e.failedAttempts === 1 ? "delivery" : "deliveries"}`
                        : "received"}
                    {" · "}
                    {e.id}
                    {e.lastFailure && e.lastFailedAt ? ` · last failed ${dayTimeSaid(e.lastFailedAt)}: ${e.lastFailure}` : ""}
                  </>
                }
                actions={
                  // Replay only what was kept: an event recorded before
                  // payloads were stored has nothing to run again.
                  e.payload ? (
                    <ActionDialog
                      action={adminReplayWebhookEvent}
                      title={`Replay ${e.type}`}
                      trigger="Replay"
                      hidden={{ event_id: e.id }}
                      confirmNote="Re-runs this event through the same idempotent handlers the live webhook uses. Already-applied effects are skipped by design."
                      fields={[{ kind: "reason" }]}
                      submitLabel="Replay event"
                    />
                  ) : (
                    <RowMeta as="span">Nothing stored to replay</RowMeta>
                  )
                }
              >
                {e.payload && (
                  <Disclosure className="mt-1" summary="payload">
                    <PayloadViewer payload={e.payload} eventType={e.type} />
                  </Disclosure>
                )}
              </ObjectRow>
            ))}
          </RowList>
        ) : (
          <ConsoleEmpty
            className="mt-2"
            title="No events recorded yet"
            body="The list fills as Stripe delivers."
          />
        )}
      </section>
    </>
  );
}
