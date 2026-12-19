import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * Second review, finding 9: a guest comes back from paying with the orders in
 * the address. One checkout's receipt has to be for exactly those orders.
 */

const A = "aaaaaaaa-1111-4111-8111-111111111111";
const A2 = "aaaaaaaa-2222-4222-8222-222222222222";
const B = "bbbbbbbb-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({ receipts: [] as string[][], remove: vi.fn(), status: vi.fn(), forget: vi.fn() }));

vi.mock("@/lib/cart", () => ({ removeCartIds: mocks.remove }));
vi.mock("@/lib/checkout-key", () => ({ forgetCheckoutKey: mocks.forget }));
vi.mock("@/lib/guest-checkout", () => ({
  readGuestReceiptForOrder: async (id: string) => mocks.receipts.find((ids) => ids.includes(id)) ?? null,
}));
vi.mock("@/lib/payments/provider", () => ({ getPaymentProvider: () => ({ getStatus: mocks.status }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        in: async (_column: string, ids: string[]) => ({
          data: ids.map((id) =>
            table === "orders" ? { id, buyer_id: "someone", status: "paid", total_cents: 100, currency: "USD" }
            : table === "payments" ? { order_id: id, provider_reference: "pi_1", amount_cents: 100, currency: "USD" }
            : { listing_id: `part-${id}` }),
          error: null,
        }),
      }),
    }),
  }),
}));

const { GET } = await import("./route");

const back = async (...orders: string[]) => {
  const response = await GET(new NextRequest(`https://drvn.test/cart/complete?payment_intent=pi_1&orders=${orders.join()}`));
  const to = new URL(response.headers.get("location")!);
  return to.pathname + to.search;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.receipts = [[A, A2], [B]];
  mocks.status.mockResolvedValue("succeeded");
});

it("second review finding 9: a paid guest checkout lands on its own receipt, whichever was started last", async () => {
  expect(await back(A, A2)).toBe(`/order-placed?placed=1&order=${A}`);
  expect(mocks.remove).toHaveBeenLastCalledWith([`part-${A}`, `part-${A2}`]);
  expect(await back(B)).toBe(`/order-placed?placed=1&order=${B}`);
  mocks.status.mockResolvedValue("processing");
  expect(await back(B)).toBe(`/order-placed?processing=1&order=${B}`);
});

it("second review finding 9: orders from two checkouts, or only some of one, are nobody's checkout", async () => {
  expect(await back(A, B)).toBe("/cart");
  expect(await back(A)).toBe("/cart");
  expect(await back("cccccccc-1111-4111-8111-111111111111")).toBe("/login");
  expect(mocks.status).not.toHaveBeenCalled();
  expect(mocks.remove).not.toHaveBeenCalled();
});
