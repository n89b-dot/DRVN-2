import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/shell-counts", () => ({ readOffersNeedingAttention: async () => 1 }));
vi.mock("@/lib/seller-page-reads", () => ({ offersWithUnread: async () => new Set<string>() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { loadOffersList, parseOffersParams } from "./offers-list";

type Row = { id: string; status: string; created_at: string; listing_id: string; buyer_id: string; listings: { id: string; title: string; seller_id: string; price_cents: number } };

/**
 * A stand-in for PostgREST's offers table, as far as the list reads it: the
 * filters, newest first, and a range. Like PostgREST, a range that starts
 * past the last row is refused (416, PGRST103) when a count is asked for or
 * there are rows; a head read answers the count.
 */
function fakeClient(rows: Row[], { refuseRows = false } = {}) {
  const ranged: { status: string; range: [number, number] }[] = [];
  function table(name: string) {
    const filters: ((row: Row) => boolean)[] = [];
    let head = false;
    let range: [number, number] | null = null;
    let statusSaid = "all";
    const builder = {
      select(_columns: string, options?: { count?: string; head?: boolean }) {
        head = Boolean(options?.head);
        return builder;
      },
      eq(column: string, value: string) {
        if (column === "status") statusSaid = `=${value}`;
        filters.push((row) => (column === "listings.seller_id" ? row.listings.seller_id === value : (row as unknown as Record<string, string>)[column] === value));
        return builder;
      },
      neq(column: string, value: string) {
        statusSaid = `!=${value}`;
        filters.push((row) => (row as unknown as Record<string, string>)[column] !== value);
        return builder;
      },
      in() {
        return builder;
      },
      order() {
        return builder;
      },
      range(from: number, to: number) {
        range = [from, to];
        ranged.push({ status: statusSaid, range });
        return builder;
      },
      maybeSingle: async () => ({ data: null, error: null }),
      then(resolve: (value: unknown) => void) {
        if (name !== "offers") return resolve({ data: [], error: null });
        const matched = rows.filter((row) => filters.every((f) => f(row))).sort((a, b) => b.created_at.localeCompare(a.created_at));
        if (head) return resolve({ data: null, count: matched.length, error: null });
        if (range && (refuseRows || range[0] >= matched.length))
          return resolve({ data: null, error: { code: "PGRST103", message: "Requested range not satisfiable" } });
        return resolve({ data: range ? matched.slice(range[0], range[1] + 1) : matched, error: null });
      },
    };
    return builder;
  }
  return { client: { from: table } as never, ranged };
}

const seller = "seller-1";
function offers(open: number, declined: number): Row[] {
  const make = (i: number, status: string): Row => ({
    id: `${status}-${i}`,
    status,
    created_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
    listing_id: "l1",
    buyer_id: "buyer-1",
    listings: { id: "l1", title: "Wheel spacers", seller_id: seller, price_cents: 10000 },
  });
  return [...Array.from({ length: open }, (_, i) => make(i, "open")), ...Array.from({ length: declined }, (_, i) => make(i, "declined"))];
}

// #330 review: page two asked for the waiting group from offset 25 even when
// fewer than 25 waited, which PostgREST refuses, so page two said the offers
// didn't load for anyone with 26 or more.
describe("reading a page of offers", () => {
  it("page two with one offer waiting reads only the rest, and loads", async () => {
    const { client, ranged } = fakeClient(offers(1, 26));
    const list = await loadOffersList(client, seller, parseOffersParams({ page: "2" }), "received");
    expect(list.failed).toBe(false);
    expect(list.total).toBe(27);
    // Page one held the waiting offer and 24 of the rest; page two the last 2.
    expect(list.items.map((item) => item.id)).toEqual(["declined-1", "declined-0"]);
    expect(ranged).toEqual([{ status: "!=open", range: [24, 25] }]);
  });

  it("page one leads with what waits, then the rest", async () => {
    const { client } = fakeClient(offers(1, 26));
    const list = await loadOffersList(client, seller, parseOffersParams({}), "received");
    expect(list.items).toHaveLength(25);
    expect(list.items[0].id).toBe("open-0");
  });

  it("a page past the end reads nothing and is not an error", async () => {
    const { client, ranged } = fakeClient(offers(1, 26));
    const list = await loadOffersList(client, seller, parseOffersParams({ page: "99" }), "received");
    expect(list.failed).toBe(false);
    expect(list.items).toEqual([]);
    expect(ranged).toEqual([]);
  });

  it("a range that misses because an offer changed after the counts is fewer rows, not a failure", async () => {
    const { client } = fakeClient(offers(1, 26), { refuseRows: true });
    const list = await loadOffersList(client, seller, parseOffersParams({ page: "2" }), "received");
    expect(list.failed).toBe(false);
    expect(list.items).toEqual([]);
  });

  it("with a status chosen, one group through the same path", async () => {
    const { client, ranged } = fakeClient(offers(1, 26));
    const list = await loadOffersList(client, seller, parseOffersParams({ status: "declined", page: "2" }), "received");
    expect(list.failed).toBe(false);
    expect(list.items).toHaveLength(1);
    expect(ranged).toEqual([{ status: "=declined", range: [25, 25] }]);
  });
});
