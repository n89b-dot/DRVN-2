import { describe, expect, it, vi } from "vitest";

// A view-only login sees no controls in the console (7.3a), so no browser
// test can press one for it any more. The server still refuses it: every
// console action checks the role itself, before anything is read or written.

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  audited: vi.fn(),
  adminClient: vi.fn(),
}));

vi.mock("@/lib/admin/guard", () => ({ getAdminContext: mocks.context }));
vi.mock("./guard", () => ({ getAdminContext: mocks.context }));
vi.mock("./audit", () => ({ auditedAction: mocks.audited }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/money-worker", () => ({ runMoneyWorkerPass: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({ refundOrder: vi.fn() }));
vi.mock("@/lib/payments/settlement", () => ({ markWebhookEventProcessed: vi.fn() }));
vi.mock("@/lib/payments/late-refund-recovery", () => ({ verifyLateRefundRecovery: vi.fn() }));
vi.mock("./replay-webhook", () => ({ dispatchRecordedWebhookEvent: vi.fn() }));
vi.mock("./alerts", () => ({ sendAdminAlert: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.adminClient }));

import { adminAddNote, adminForceRefund, adminRemoveListing, adminSuspendUser, adminUnsuspendUser } from "./actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("a view-only login is refused on the server (7.3a)", () => {
  const ID = "6f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
  const cases = [
    ["Unsuspend", () => adminUnsuspendUser(null, form({ user_id: ID, reason: "Viewer attempted" }))],
    ["Suspend", () => adminSuspendUser(null, form({ user_id: ID, reason: "Viewer attempted" }))],
    ["Take down", () => adminRemoveListing(null, form({ listing_id: ID, reason: "Viewer attempted" }))],
    ["Force refund", () => adminForceRefund(null, form({ order_id: ID, reason: "Viewer attempted" }))],
    ["Add note", () => adminAddNote(null, form({ subject_type: "user", subject_id: ID, reason: "Viewer attempted" }))],
  ] as const;

  it.each(cases)("%s says read-only and touches nothing", async (_name, run) => {
    mocks.context.mockResolvedValue({ userId: "viewer-1", role: "viewer" });
    await expect(run()).resolves.toEqual({ error: "Read-only access — this console login can look, not act." });
    expect(mocks.audited).not.toHaveBeenCalled();
    expect(mocks.adminClient).not.toHaveBeenCalled();
  });
});
