import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9 (11): a checkout whose payment was never created is released by one
 * audited staff command, after staff check Stripe. The page offers it only on
 * an open unmapped-request case it could read the request for.
 */

const mocks = vi.hoisted(() => ({
  dialogs: [] as { title: string; fields: { kind: string; name?: string; placeholder?: string; options?: { value: string }[] }[] }[],
  context: vi.fn(),
  audited: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/queries", () => ({
  getPaymentsOps: async () => ({
    recoveries: [
      { id: "rec-1", kind: "reversal_failed", status: "open", order_id: null, amount_cents: 2500, detail: null, created_at: "2026-11-01T00:00:00Z", last_seen_at: "2026-11-01T00:00:00Z", orderTitle: "Order", recovery_key: null, paymentRequest: null },
      {
        id: "6f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f", kind: "capture_unresolved", status: "open", order_id: null, amount_cents: null,
        detail: "Provider mapping unresolved", created_at: "2026-11-02T00:00:00Z", last_seen_at: "2026-11-02T00:00:00Z", orderTitle: "—",
        recovery_key: "request:checkout:abc",
        paymentRequest: { correlationId: "corr-123", createdAt: "2026-11-01T00:00:00Z", totalCents: 5000, orderCount: 1 },
      },
    ],
    openRecoveryTotal: 2,
    searched: { recoveries: 1, intents: 0, carry: 0, refundOps: 0 },
    totals: { pipeline: 0, stuckTransfers: 0, stuckCarryPayouts: 0, refundOps: 0, failingRefunds: 0, alertBacklog: 0 },
    stuckIntents: [], stuckCarryPayouts: [], refundOps: [], alertBacklog: [], recentEvents: [],
  }),
}));
vi.mock("../_components/action-dialog", () => ({
  ActionDialog: (props: (typeof mocks.dialogs)[number]) => {
    mocks.dialogs.push(props);
    return null;
  },
}));
vi.mock("../_components/payload-viewer", () => ({ PayloadViewer: () => null }));

// The server action, with its collaborators stubbed.
vi.mock("@/lib/admin/guard", () => ({ getAdminContext: mocks.context }));
vi.mock("@/lib/admin/audit", () => ({ auditedAction: mocks.audited, RefusedOperationError: class extends Error {} }));
vi.mock("@/lib/payments/late-refund-recovery", () => ({ verifyLateRefundRecovery: mocks.verify }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/money-worker", () => ({ runMoneyWorkerPass: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({ refundOrder: vi.fn() }));
vi.mock("@/lib/payments/settlement", () => ({ markWebhookEventProcessed: vi.fn() }));
vi.mock("@/lib/payments/webhook-failures", () => ({ recordWebhookFailure: vi.fn() }));
vi.mock("@/lib/admin/replay-webhook", () => ({ dispatchRecordedWebhookEvent: vi.fn() }));
vi.mock("@/lib/admin/alerts", () => ({ sendAdminAlert: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const { default: AdminPaymentsPage } = await import("./page");
const { adminReleaseUncreatedPayment } = await import("@/lib/admin/actions");

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  mocks.dialogs = [];
  mocks.context.mockResolvedValue({ userId: "admin-1", role: "admin" });
  mocks.audited.mockReset().mockResolvedValue({ released: 1 });
});

const CASE = "6f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";

describe("releasing a checkout whose payment was never created (Round 9, 11)", () => {
  it("is offered once, on the unmapped-request case, naming what to search Stripe for", async () => {
    renderToStaticMarkup(await AdminPaymentsPage({ searchParams: Promise.resolve({}) }));
    const release = mocks.dialogs.filter((d) => d.title === "Nothing was charged: release the checkout");
    expect(release).toHaveLength(1);
    expect((release[0] as unknown as { confirmNote: string; hidden: Record<string, string> }).confirmNote).toContain("correlation_id corr-123");
    expect((release[0] as unknown as { hidden: Record<string, string> }).hidden).toEqual({ recovery_id: CASE });
  });

  it("doesn't offer closing the case while the checkout still holds its parts (review 3)", async () => {
    renderToStaticMarkup(await AdminPaymentsPage({ searchParams: Promise.resolve({}) }));
    const close = mocks.dialogs.filter((d) => d.title === "Close recovery case");
    expect(close.map((d) => (d as unknown as { hidden: Record<string, string> }).hidden.recovery_id)).toEqual(["rec-1"]);
  });

  it("runs as the one audited command, with what staff checked as its reason", async () => {
    const result = await adminReleaseUncreatedPayment(null, form({ recovery_id: CASE, note: "Searched Stripe: no payment" }));
    expect(result).toEqual({ ok: "Nothing was charged: the checkout is closed and its parts are back on sale." });
    expect(mocks.audited.mock.calls[0][1]).toMatchObject({ action: "recovery.release_uncreated", subjectId: CASE, reason: "Searched Stripe: no payment" });
  });

  it("needs what staff checked, and says the database's refusal", async () => {
    expect(await adminReleaseUncreatedPayment(null, form({ recovery_id: CASE, note: " " }))).toEqual({
      error: "Say what you checked in Stripe — it goes in the audit log.",
    });
    expect(mocks.audited).not.toHaveBeenCalled();
    mocks.audited.mockRejectedValueOnce(new Error("Wait until 24 hours after the checkout began"));
    expect(await adminReleaseUncreatedPayment(null, form({ recovery_id: CASE, note: "Searched" }))).toEqual({
      error: "Wait until 24 hours after the checkout began",
    });
  });
});
