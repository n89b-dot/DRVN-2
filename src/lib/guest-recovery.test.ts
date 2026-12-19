import { beforeEach, expect, it, vi } from "vitest";

/**
 * Second review, findings 8 and 9: what a guest's browser can reopen. Real
 * signed receipts, the real readers, and a database that holds two guests'
 * checkouts; nothing about who may read what is mocked.
 */

const jar = new Map<string, string>();
const reads: string[] = [];
const A = "aaaaaaaa-1111-4111-8111-111111111111";
const B = "bbbbbbbb-2222-4222-8222-222222222222";
const B2 = "bbbbbbbb-3333-4333-8333-333333333333";
const PICKUP = { name: "Collection", line1: "", line2: null, city: "", postcode: "", country: "", state: null, phone: null, isCollection: true };

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;

function seed() {
  const order = (id: string, buyer: string, status = "pending") => ({
    id, buyer_id: buyer, status, origin_offer_id: null, subtotal_cents: 5000, shipping_cents: 0, total_cents: 5000,
    platform_fee_cents: 500, seller_id: `seller-${id}`,
  });
  const item = (id: string) => ({
    id: `item-${id}`, order_id: id, listing_id: `part-${id}`, title: `Part ${id.slice(0, 1)}`, price_cents: 5000, shipping_cents: 0,
  });
  const attempt = (key: string, buyer: string, ids: string[]) => ({
    idempotency_key: key, buyer_id: buyer, checkout_request_key: null,
    checkout_context: { version: 1, shipping: PICKUP, quoteIds: {} },
    result: { orders: ids.map((id) => ({ order_id: id, listing_ids: [`part-${id}`] })), skipped: [] },
  });
  tables = {
    orders: [order(A, "guest-a"), order(B, "guest-b"), order(B2, "guest-b")],
    order_items: [item(A), item(B), item(B2)],
    purchase_attempts: [attempt("key-a", "guest-a", [A]), attempt("key-b", "guest-b", [B, B2])],
    listing_images: [],
    profiles: [],
  };
}

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      reads.push(table);
      let rows = tables[table];
      const query = {
        select: () => query,
        order: () => query,
        eq: (column: string, value: unknown) => { rows = rows.filter((row) => row[column] === value); return query; },
        is: (column: string, value: unknown) => { rows = rows.filter((row) => row[column] === value); return query; },
        in: (column: string, values: unknown[]) => { rows = rows.filter((row) => values.includes(row[column])); return query; },
        contains: (column: string, value: { orders: { order_id: string }[] }) => {
          rows = rows.filter((row) =>
            (row[column] as { orders: { order_id: string }[] }).orders.some((o) => o.order_id === value.orders[0].order_id));
          return query;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return query;
    },
  }),
}));

import { loadGuestCheckoutForOrder, loadInFlightCheckout } from "./checkout-data";
import { readGuestReceiptForOrder, readGuestReceipts, setGuestReceipt } from "./guest-checkout";

const cookieOf = (orderId: string) => `drvn_guest_orders_${orderId}`;

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "anon-key-for-tests";
  process.env.SUPABASE_SECRET_KEY ??= "service-key-for-tests";
  vi.useRealTimers();
  jar.clear();
  reads.length = 0;
  seed();
});

it("second review finding 9: a guest's receipt opens its own checkout and nothing else, before any order is read", async () => {
  await setGuestReceipt([A]);

  expect((await loadInFlightCheckout(null, [A]))?.lines.map((line) => line.title)).toEqual(["Part a"]);
  reads.length = 0;
  expect(await loadInFlightCheckout(null, [B])).toBeNull();
  expect(await loadInFlightCheckout(null, [A, B])).toBeNull();
  expect(await loadGuestCheckoutForOrder(B)).toEqual({ state: "missing" });
  expect(reads).toEqual([]);
});

it("second review finding 9: a changed or expired receipt opens nothing", async () => {
  await setGuestReceipt([A]);
  const signed = jar.get(cookieOf(A))!;
  const [payload, signature] = signed.split(".");
  const swapped = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), ids: [B] })).toString("base64url");
  for (const forged of [`${payload}.${signature.slice(0, -2)}AA`, `${swapped}.${signature}`]) {
    jar.clear();
    jar.set(cookieOf(A), forged);
    jar.set(cookieOf(B), forged);
    expect(await loadInFlightCheckout(null, [A])).toBeNull();
    expect(await loadInFlightCheckout(null, [B])).toBeNull();
  }
  // A real receipt under another checkout's name proves nothing for it.
  jar.clear();
  jar.set(cookieOf(B), signed);
  expect(await readGuestReceipts()).toEqual([]);

  jar.clear();
  jar.set(cookieOf(A), signed);
  vi.useFakeTimers({ now: Date.now() + 6 * 60 * 60 * 1000 });
  expect(await loadInFlightCheckout(null, [A])).toBeNull();
  expect(reads).toEqual([]);
});

it("second review finding 9: starting checkout B keeps the receipt for checkout A, and never joins them", async () => {
  await setGuestReceipt([A]);
  const first = jar.get(cookieOf(A));
  await setGuestReceipt([B, B2]);
  expect(jar.get(cookieOf(A))).toBe(first);
  expect(await readGuestReceiptForOrder(B2)).toEqual([B, B2]);

  expect(await loadGuestCheckoutForOrder(A)).toMatchObject({ state: "live", attempt: { orderIds: [A], idempotencyKey: "key-a", buyerId: "guest-a" } });
  expect(await loadGuestCheckoutForOrder(B2)).toMatchObject({ state: "live", attempt: { orderIds: [B, B2], idempotencyKey: "key-b" } });
  // Part of a checkout is not that checkout.
  expect(await loadInFlightCheckout(null, [B])).toBeNull();
});

it("second review finding 9: retrying a checkout doesn't make its receipt last longer", async () => {
  await setGuestReceipt([A]);
  const first = jar.get(cookieOf(A));
  vi.useFakeTimers({ now: Date.now() + 60_000 });
  await setGuestReceipt([A]);
  expect(jar.get(cookieOf(A))).toBe(first);
});

it("second review finding 8: a guest's held pickup comes back as a pickup", async () => {
  await setGuestReceipt([A]);
  expect(await loadGuestCheckoutForOrder(A)).toMatchObject({
    state: "live", attempt: { listingIds: [`part-${A}`], resume: { shipping: PICKUP, quoteIds: {} } },
  });
});

it("second review finding 9: a checkout that is partly over, an offer's, or not the whole receipt isn't reopened", async () => {
  await setGuestReceipt([B, B2]);
  tables.orders[1].status = "paid";
  expect(await loadGuestCheckoutForOrder(B)).toEqual({ state: "error" });
  tables.orders[2].status = "paid";
  expect(await loadGuestCheckoutForOrder(B)).toEqual({ state: "ended", paid: true });

  seed();
  tables.orders[2].origin_offer_id = "offer-1";
  expect(await loadGuestCheckoutForOrder(B)).toEqual({ state: "error" });

  seed();
  jar.clear();
  await setGuestReceipt([B]);
  expect(await loadGuestCheckoutForOrder(B)).toEqual({ state: "error" });
});

it("second review finding 5: a held basket with a part or an amount missing is not shown at all", async () => {
  const parts = [`part-${B}`, `part-${B2}`];
  expect((await loadInFlightCheckout("guest-b", [B, B2], parts))?.lines).toHaveLength(2);

  tables.order_items = tables.order_items.filter((item) => item.order_id !== B2);
  expect(await loadInFlightCheckout("guest-b", [B, B2], parts)).toBeNull();

  seed();
  tables.order_items[1].price_cents = 4000;
  expect(await loadInFlightCheckout("guest-b", [B, B2], parts)).toBeNull();

  seed();
  tables.order_items[1].listing_id = "another-part";
  expect(await loadInFlightCheckout("guest-b", [B, B2], parts)).toBeNull();
});
