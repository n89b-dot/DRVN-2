import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A refund the card provider refuses (refund retries). The real resume sweep
 * (resumeIncompleteRefunds → runRefundOperation → ensureProviderRefund)
 * against one in-memory refund_operations row and a fake provider. The
 * refusal is recorded as final or temporary on the operation; the database
 * (refund_operations_refusal_recorded) keeps the order's one open recovery
 * and tells staff, so the app opens no recovery and sends no alert of its
 * own. A timeout is never a refusal.
 */

const providerRefund = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const sendAdminAlert = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/admin/alerts", () => ({ sendAdminAlert }));
vi.mock("./provider", () => ({ getPaymentProvider: () => ({ refund: providerRefund }) }));
vi.mock("./stripe", () => ({ stripeSecretKey: () => null, stripeClient: () => { throw new Error("no Stripe in this test"); }, mapStripeRefundResult: vi.fn() }));
vi.mock("./reversal-recovery", () => ({ recoverTransferReversal: vi.fn() }));

import { resumeIncompleteRefunds } from "./refunds";

const OPERATION = "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const ORDER = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
type Row = Record<string, unknown>;
let row: Row;

/** refund_operations as PostgREST would answer the sweep's three shapes. */
function fakeAdmin() {
  return {
    rpc,
    from(table: string) {
      // The database records a refusal on the order's one recovery: the
      // app never writes payment_recoveries itself.
      if (table !== "refund_operations") throw new Error(`unexpected table ${table}`);
      const filters: ((r: Row) => boolean)[] = [];
      let patch: Row | null = null;
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.update = (fields: Row) => { patch = fields; return builder; };
      builder.eq = (column: string, value: unknown) => { filters.push((r) => r[column] === value); return builder; };
      builder.in = (column: string, values: unknown[]) => { filters.push((r) => values.includes(r[column])); return builder; };
      builder.lt = (column: string, value: string) => { filters.push((r) => String(r[column]) < value); return builder; };
      builder.or = (filter: string) => {
        const due = /^next_attempt_at\.is\.null,next_attempt_at\.lte\.(.+)$/.exec(filter)!;
        filters.push((r) => r.next_attempt_at === null || String(r.next_attempt_at) <= due[1]);
        return builder;
      };
      builder.order = () => builder;
      builder.limit = () => builder;
      const matched = () => filters.every((f) => f(row));
      const apply = () => {
        if (!matched()) return [];
        if (patch) row = { ...row, ...patch };
        return [row];
      };
      builder.maybeSingle = async () => ({ data: matched() ? row : null, error: null });
      builder.then = (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: apply(), error: null });
      return builder;
    },
  } as never;
}

beforeEach(() => {
  providerRefund.mockReset();
  rpc.mockReset();
  row = {
    id: OPERATION, order_id: ORDER, payment_reference: "pi_sweep", amount_cents: 2500, currency: "usd",
    reason: "sweep test", requested_by: "admin:test", idempotency_key: `refund:${OPERATION}`,
    refund_reference: null, reversal_reference: null, reversal_due_cents: null, status: "requested",
    external: false, attempts: 0, recovery_id: null, provider_status: null,
    replacement_transfer_reference: null, replaces_adjustment_id: null,
    next_attempt_at: null, updated_at: new Date(Date.now() - 60 * 60_000).toISOString(),
  };
});

beforeEach(() => {
  providerRefund.mockReset();
  rpc.mockReset();
  sendAdminAlert.mockReset();
  row = {
    id: OPERATION, order_id: ORDER, payment_reference: "pi_refused", amount_cents: 2500, currency: "usd",
    reason: "refusal test", requested_by: "scheduler:dispute_sla", idempotency_key: `refund:${OPERATION}`,
    refund_reference: null, reversal_reference: null, reversal_due_cents: null, status: "requested",
    external: false, attempts: 0, recovery_id: null, provider_status: null,
    replacement_transfer_reference: null, replaces_adjustment_id: null,
    next_attempt_at: null, updated_at: new Date(Date.now() - 60 * 60_000).toISOString(),
  };
});

describe("a refund the card provider refuses (refund retries)", () => {
  it("records a final refusal as final, and opens no recovery and sends no alert itself", async () => {
    providerRefund.mockResolvedValue({ status: "failed", reason: "No such payment_intent", refusal: "final" });
    await resumeIncompleteRefunds(fakeAdmin(), { batch: 3 });
    expect(row).toMatchObject({ status: "failed", failure_kind: "final", last_error: "No such payment_intent" });
    // The fake refuses any table but refund_operations: no recovery written.
    expect(sendAdminAlert).not.toHaveBeenCalled();
  });

  it("records a temporary refusal as temporary", async () => {
    providerRefund.mockResolvedValue({ status: "failed", reason: "balance_insufficient", refusal: "temporary" });
    await resumeIncompleteRefunds(fakeAdmin(), { batch: 3 });
    expect(row).toMatchObject({ status: "failed", failure_kind: "temporary" });
    expect(sendAdminAlert).not.toHaveBeenCalled();
  });

  it("takes a refusal with no reason given as final", async () => {
    providerRefund.mockResolvedValue({ status: "failed" });
    await resumeIncompleteRefunds(fakeAdmin(), { batch: 3 });
    expect(row).toMatchObject({ status: "failed", failure_kind: "final" });
  });

  it("never counts a timeout: the refund stays in flight to be confirmed", async () => {
    providerRefund.mockResolvedValue({ status: "unknown", reason: "provider timed out" });
    await resumeIncompleteRefunds(fakeAdmin(), { batch: 3 });
    expect(row.status).toBe("provider_pending");
    expect(row).not.toHaveProperty("failure_kind");
    providerRefund.mockRejectedValue(new Error("socket hang up"));
    // Time passes: the backoff ends and the row is old enough to resume.
    row = { ...row, next_attempt_at: null, updated_at: new Date(Date.now() - 60 * 60_000).toISOString() };
    await resumeIncompleteRefunds(fakeAdmin(), { batch: 3 });
    expect(row.status).toBe("provider_pending");
    expect(row).not.toHaveProperty("failure_kind");
    expect(sendAdminAlert).not.toHaveBeenCalled();
  });
});
