
import {
  Badge,
  type BadgeTone,
  Block,
  FieldHint,
  RowMeta,
  RowTitle,
  TextLink,
  TileHead,
} from "@/components/ui";

import { formatPrice } from "@/lib/payments/fee";
import {
  LEDGER_FETCH_CAP,
  type SellerLedger,
  type LedgerState,
} from "@/lib/payments/ledger";
import { payoutClearsPhrase } from "@/lib/payments/payout-hold";

const STATE_LABEL: Record<LedgerState, string> = {
  held: "On hold",
  clearing: "Clearing",
  available: "Available",
  paid_out: "Paid out",
};

const STATE_TONE: Record<LedgerState, BadgeTone> = {
  held: "spent",
  clearing: "live",
  available: "ok",
  paid_out: "spent",
};

/** Whole units — the exact figure lives on each order line below. */
function compactMoney(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

/** The latest N ledger lines shown inside settings — the full history is on
 *  each order; this section is about where the money stands, not archaeology. */
const RECENT_LINES = 25;

/**
 * Settings → Payouts: what you've earned and where it stands. Everything is
 * derived from `orders` at request time (see src/lib/payments/ledger.ts) —
 * there is no payouts table and nothing to reconcile. Server-rendered and
 * passed into the client SettingsPanel as a slot.
 */
export function PayoutsSection({
  ledger,
  paymentsLive,
}: {
  /** Null when the ledger couldn't be read (R2-05) — shown as unavailable,
   *  never as $0. */
  ledger: SellerLedger | null;
  paymentsLive: boolean;
}) {
  if (!ledger) {
    return (
      <Block as="section" quiet id="payouts">
        <TileHead label="What you've earned" />
        <FieldHint role="status" className="max-w-[62ch]">
          We couldn&apos;t load your earnings just now, so there are no totals to show. Your
          sales and payouts are unaffected.
        </FieldHint>
        <TextLink href="/payouts" className="mt-3 inline-block">
          Try again →
        </TextLink>
      </Block>
    );
  }
  // Payouts never go below zero; label costs a payout couldn't cover are
  // owed separately and come off the next one (20261005110100).
  const lifetimeCents =
    ledger.heldCents +
    ledger.clearingCents +
    ledger.availableCents +
    ledger.paidOutCents -
    ledger.owedCents;
  const lines = ledger.lines.slice(0, RECENT_LINES);

  return (
    <Block as="section" quiet id="payouts">
      <TileHead
        label="What you've earned"
        end={!paymentsLive ? <Badge tone="muted" className="whitespace-nowrap">Test mode</Badge> : undefined}
      />
      {/* The page head already says what this is; the tile states the rule. */}
      <FieldHint className="max-w-[62ch]">
        Clears {payoutClearsPhrase(ledger.hold)}.
        {!paymentsLive && " Test mode — no real money has moved."}
      </FieldHint>

      <div className="mt-3">
        <div className="sheet__row items-baseline">
          <span>Clearing</span>
          <b>{compactMoney(ledger.clearingCents)}</b>
        </div>
        <div className="sheet__row items-baseline">
          <span>Available</span>
          <b>{compactMoney(ledger.availableCents)}</b>
        </div>
        {ledger.owedCents > 0 && (
          <div className="sheet__row items-baseline">
            <span>Label costs owed — off your next payout</span>
            <b>−{compactMoney(ledger.owedCents)}</b>
          </div>
        )}
        {ledger.creditCents > 0 && (
          <div className="sheet__row items-baseline">
            <span>Label refund credit — sent to your Stripe balance within a day</span>
            <b>{compactMoney(ledger.creditCents)}</b>
          </div>
        )}
        <div className="sheet__row items-baseline">
          <span>{ledger.truncated ? `Net, every unpaid sale and the latest ${LEDGER_FETCH_CAP} paid` : "Lifetime net"}</span>
          <b>{compactMoney(lifetimeCents)}</b>
        </div>
      </div>
      {ledger.truncated && (
        <FieldHint className="mt-2 max-w-[62ch]">
          Held, clearing and available cover every sale not yet paid. Paid out covers your latest{" "}
          {LEDGER_FETCH_CAP} paid sales; older ones keep their breakdown on each order.
        </FieldHint>
      )}

      {lines.length === 0 ? (
        <FieldHint className="mt-4 max-w-[62ch]">
          Nothing to pay out yet. Once a buyer&apos;s order is paid and delivered, it lands here
          with the fee already worked out.
        </FieldHint>
      ) : (
        <>
          <table className="ledger mt-4">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col" className="text-right">
                  Payout
                </th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.orderId}>
                  <td>
                    <RowTitle href={`/orders/${line.orderId}`} className="block">
                      {line.title}
                    </RowTitle>
                    <RowMeta as="span" className="block">
                      {line.deliveredAt
                        ? `Delivered ${new Date(line.deliveredAt).toLocaleDateString()}`
                        : "Awaiting delivery confirmation"}
                    </RowMeta>
                    {line.refundedCents > 0 && (
                      <RowMeta as="span" className="block">
                        {formatPrice(line.refundedCents)} refunded to the buyer · −
                        {formatPrice(line.refundShareCents)} from your share,{" "}
                        {formatPrice(line.feeRefundShareCents)} from DRVN&apos;s fee
                      </RowMeta>
                    )}
                    {line.carriedCents < 0 && (
                      <RowMeta as="span" className="block">
                        {formatPrice(-line.carriedCents)} of label costs{" "}
                        {line.carrySettled ? "taken from a later payout" : "come off your next payout"}
                      </RowMeta>
                    )}
                    {line.carriedInCents > 0 && (
                      <RowMeta as="span" className="block">
                        −{formatPrice(line.carriedInCents)} kept back for earlier orders&apos; label costs
                      </RowMeta>
                    )}
                  </td>
                  <td className="ledger__num" data-label="Payout">
                    {formatPrice(line.payoutCents)}
                  </td>
                  <td>
                    <Badge tone={STATE_TONE[line.state]}>{STATE_LABEL[line.state]}</Badge>
                    {line.state === "clearing" && line.availableAt && (
                      <RowMeta as="span" className="mt-1 block">
                        Clears {new Date(line.availableAt).toLocaleDateString()}
                      </RowMeta>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {ledger.lines.length > RECENT_LINES && (
            <FieldHint className="mt-3">
              Showing the latest {RECENT_LINES} of {ledger.lines.length} — every sale keeps its
              full breakdown on the order itself.
            </FieldHint>
          )}
        </>
      )}

      <div className="mt-4 flex flex-wrap gap-4">
        <TextLink href="/orders?view=sales">
          Sales history →
        </TextLink>
        <TextLink href="/fees">
          Fee schedule →
        </TextLink>
      </div>
    </Block>
  );
}
