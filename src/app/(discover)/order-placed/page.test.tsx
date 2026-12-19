import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

/** Second review, finding 9: the receipt page shows one checkout's orders. */

const A = "aaaaaaaa-1111-4111-8111-111111111111";
const B = "bbbbbbbb-1111-4111-8111-111111111111";
const mocks = vi.hoisted(() => ({ receipts: [] as string[][], read: [] as string[][] }));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/guest-checkout", () => ({
  readGuestReceipts: async () => mocks.receipts,
  readGuestReceiptForOrder: async (id: string) => mocks.receipts.find((ids) => ids.includes(id)) ?? null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        order: () => query,
        in: (_column: string, ids: string[]) => {
          mocks.read.push(ids);
          return query;
        },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return query;
    },
  }),
}));

const { default: OrderPlacedPage } = await import("./page");
const open = async (params: Record<string, string | string[]>) =>
  renderToStaticMarkup(await OrderPlacedPage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  mocks.receipts = [[B], [A]];
  mocks.read.length = 0;
});

it("second review finding 9: the address names the receipt; without one, the newest", async () => {
  await open({ order: A }).catch(() => {});
  expect(mocks.read[0]).toEqual([A]);
  mocks.read.length = 0;
  await open({}).catch(() => {});
  expect(mocks.read[0]).toEqual([B]);
});

it("second review finding 9: an order this browser has no receipt for reads nothing", async () => {
  await expect(open({ order: "cccccccc-1111-4111-8111-111111111111" })).rejects.toThrow("redirect:/marketplace");
  await expect(open({ order: [A, B] })).rejects.toThrow("redirect:/marketplace");
  expect(mocks.read).toEqual([]);
});
