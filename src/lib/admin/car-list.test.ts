import { beforeEach, describe, expect, it, vi } from "vitest";

/** Cars the list doesn't have: the console's read, and staff's decision. */

const mocks = vi.hoisted(() => ({ context: vi.fn(), sessionRpc: vi.fn(), readRpc: vi.fn(), find: vi.fn(), revalidate: vi.fn(), listChanged: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("./guard", () => ({ getAdminContext: mocks.context, adminReadClient: async () => ({ rpc: mocks.readRpc }) }));
vi.mock("./audit", () => ({ auditedAction: vi.fn() }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/money-worker", () => ({ runMoneyWorkerPass: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({ refundOrder: vi.fn() }));
vi.mock("@/lib/payments/settlement", () => ({ markWebhookEventProcessed: vi.fn() }));
vi.mock("@/lib/payments/late-refund-recovery", () => ({ verifyLateRefundRecovery: vi.fn() }));
vi.mock("./replay-webhook", () => ({ dispatchRecordedWebhookEvent: vi.fn() }));
vi.mock("./alerts", () => ({ sendAdminAlert: vi.fn() }));
vi.mock("@/lib/vehicles/catalog", () => ({ findCatalogCars: mocks.find, carListChanged: mocks.listChanged }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.sessionRpc }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { adminResolveUnlistedCar } from "./actions";
import { capabilityFor } from "./capabilities";
import { getUnlistedCars } from "./car-list";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const typed = { typed_make: "Genisis ", typed_model: "Copue", reason: "A typing slip" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.context.mockResolvedValue({ userId: "admin-1", role: "admin" });
  mocks.sessionRpc.mockResolvedValue({ data: { make: "Hyundai", model: "Genesis Coupe", modelAdded: false }, error: null });
  mocks.find.mockResolvedValue({ cars: [], year: null });
});

describe("staff's decision", () => {
  it("is a registered admin action family", () => {
    expect(capabilityFor("car_list.added")?.requires).toBe("admin");
  });

  it("sends the words exactly as typed, since they are the key, and the list's name tidied", async () => {
    const result = await adminResolveUnlistedCar(null, form({ ...typed, decision: "list", list_make: " Hyundai ", list_model: "Genesis Coupe" }));
    expect(mocks.sessionRpc).toHaveBeenCalledWith("resolve_unlisted_car", {
      p_make: "Genisis ", p_model: "Copue", p_decision: "list", p_reason: "A typing slip", p_list_make: "Hyundai", p_list_model: "Genesis Coupe",
    });
    expect(result).toEqual({ ok: "Tied to Hyundai Genesis Coupe." });
  });

  it("says when a car was added, and when it will show", async () => {
    mocks.sessionRpc.mockResolvedValue({ data: { make: "Zastava", model: "Florida", modelAdded: true }, error: null });
    const result = await adminResolveUnlistedCar(null, form({ ...typed, decision: "list", list_make: "Zastava", list_model: "Florida" }));
    expect(result).toEqual({ ok: "Zastava Florida is in the list. It shows in everyone's picker within a minute." });
    expect(mocks.listChanged).toHaveBeenCalledOnce();
  });

  it("leaves a car without naming one", async () => {
    const result = await adminResolveUnlistedCar(null, form({ ...typed, decision: "leave" }));
    expect(mocks.sessionRpc).toHaveBeenCalledWith("resolve_unlisted_car", { p_make: "Genisis ", p_model: "Copue", p_decision: "leave", p_reason: "A typing slip" });
    expect(result).toEqual({ ok: "Left as typed." });
    expect(mocks.listChanged).not.toHaveBeenCalled();
  });

  it("asks nothing of the database without a car chosen, a note, or from a view-only login", async () => {
    expect(await adminResolveUnlistedCar(null, form({ ...typed, decision: "list", list_make: "Hyundai" }))).toEqual({ error: "Give the make and the model." });
    expect(await adminResolveUnlistedCar(null, form({ ...typed, reason: " ", decision: "leave" }))).toEqual({ error: "A note is required. It goes in the audit log." });
    mocks.context.mockResolvedValue({ userId: "viewer-1", role: "viewer" });
    expect(await adminResolveUnlistedCar(null, form({ ...typed, decision: "leave" }))).toEqual({ error: expect.stringContaining("Read-only") });
    expect(mocks.sessionRpc).not.toHaveBeenCalled();
  });

  it("asks for the authenticator again when the database does", async () => {
    mocks.sessionRpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Admin step-up required" } });
    expect(await adminResolveUnlistedCar(null, form({ ...typed, decision: "leave" }))).toEqual({ error: "Confirm your authenticator again, then retry." });
  });
});

describe("the read", () => {
  const row = { make: "BMW", model: "M3 Competition", cars: 1, listings: 0, year_from: 2021, year_to: 2021, first_at: "2026-12-01T00:00:00Z", reason: null, left_at: null, total: 26 };

  it("suggests what is near it, by fewer words when all of them find nothing", async () => {
    mocks.readRpc.mockResolvedValue({ data: [row], error: null });
    mocks.find.mockImplementation(async (query: string) => ({ cars: query === "BMW M3" ? [{ make: "BMW", model: "M3" }] : [], year: null }));
    const result = await getUnlistedCars("open");
    expect(result).toMatchObject({ total: 26, hasMore: true, rows: [{ model: "M3 Competition", near: ["BMW M3"] }] });
  });

  it("still lists the car when the suggestions can't be read, and says when the cars can't", async () => {
    mocks.readRpc.mockResolvedValue({ data: [row], error: null });
    mocks.find.mockRejectedValue(new Error("down"));
    expect((await getUnlistedCars("open")).rows[0].near).toEqual([]);
    mocks.readRpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    expect(await getUnlistedCars("open")).toMatchObject({ failed: true, rows: [] });
  });
});
