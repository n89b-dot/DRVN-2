import { beforeEach, expect, it, vi } from "vitest";

/**
 * Walk-through issue 5: a buyer sending a part back pressed "Add tracking —
 * it's shipped" with the tracking number empty and was told to check a
 * prepaid label. A missing carrier or tracking number is said next to its
 * own field; a number that isn't the prepaid label's says so.
 */

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/shipping/return-label", () => ({ ensureReturnLabel: vi.fn() }));
vi.mock("@/lib/shipping/provider", () => ({ getShippingProvider: vi.fn(), integratedShippingEnabled: () => false }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "buyer-1" } } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === "returns"
              ? { data: { id: "ret-1", order_id: "order-1" } }
              : { data: { id: "order-1", buyer_id: "buyer-1", seller_id: "seller-1" } },
        }),
      }),
    }),
    rpc: mocks.rpc,
  }),
}));
vi.mock("./fulfillment", () => ({ loadFulfillmentProfile: vi.fn(), returnAddress: vi.fn() }));
vi.mock("./order-thread", () => ({ postOrderEvent: vi.fn() }));
vi.mock("./returns", () => ({ completeReturn: vi.fn(), RETURN_SHIP_DAYS: 7 }));

const { markReturnShipped } = await import("./return-actions");

function form(fields: Record<string, string>) {
  const data = new FormData();
  data.set("return_id", "ret-1");
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "Carrier and tracking are required" } });
});

it("walk-through issue 5: an empty tracking number is asked for next to its field", async () => {
  const result = await markReturnShipped({}, form({ carrier: "USPS", tracking_number: "" }));
  expect(result.fieldErrors).toEqual({ tracking_number: "Enter the tracking number." });
  expect(result.error).toBeUndefined();
});

it("walk-through issue 5: an empty carrier is asked for next to its field too", async () => {
  const result = await markReturnShipped({}, form({ carrier: " ", tracking_number: "" }));
  expect(result.fieldErrors).toEqual({
    carrier: "Enter the carrier.",
    tracking_number: "Enter the tracking number.",
  });
});

it("walk-through issue 5: a number that isn't the prepaid label's says so", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "Tracking differs from the prepaid label" } });
  const result = await markReturnShipped({}, form({ carrier: "USPS", tracking_number: "9400" }));
  expect(result.fieldErrors).toEqual({
    tracking_number: "That isn't the number on your prepaid label. Leave it empty to use the label's.",
  });
});

it("any other failure keeps the general message", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
  const result = await markReturnShipped({}, form({ carrier: "USPS", tracking_number: "9400" }));
  expect(result.error).toContain("Couldn't confirm dispatch");
  expect(result.fieldErrors).toBeUndefined();
});
