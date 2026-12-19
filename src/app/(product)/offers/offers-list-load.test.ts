import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/shell-counts", () => ({ readOffersNeedingAttention: async () => 1 }));
vi.mock("@/lib/seller-page-reads", () => ({ offersWithUnread: async () => new Set<string>() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { loadOffersList, parseOffersParams } from "./offers-list";

type Row = { id: string; status: string; expires_at?: string | null; created_at: string; listing_id: string; buyer_id: string; listings: { id: string; title: string; seller_id: string; price_cents: number } };

/** The `or` filters the list sends: each condition, `and(…)` and `in.(…)`, as PostgREST reads them. */
function orFilter(expression: string): (row: Row) => boolean {
  const split = (text: string) => {
    const parts: string[] = [];
    let depth = 0;
    let part = "";
    for (const char of text) {
      if (char === "(") depth += 1;
      if (char === ")") depth -= 1;
      if (char === "," && depth === 0) {
        parts.push(part);
        part = "";
      } else part += char;
    }
    return [...parts, part];
  };
  const test = (condition: string, row: Row): boolean => {
    const and = condition.match(/^and\((.*)\)$/);
    if (and) return split(and[1]).every((inner) => test(inner, row));
    const [, column, operator, value] = condition.match(/^(\w+)\.(\w+)\.(.*)$/)!;
    const held = (row as unknown as Record<string, string | null>)[column] ?? null;
    if (operator === "is") return held === null;
    if (held === null) return false;
    if (operator === "eq") return held === value;
    if (operator === "neq") return held !== value;
    if (operator === "in") return value.slice(1, -1).split(",").includes(held);
    if (operator === "gt") return Date.parse(held) > Date.parse(value);
    if (operator === "lte") return Date.parse(held) <= Date.parse(value);
    throw new Error(`unexpected ${condition}`);
  };
  return (row) => split(expression).some((condition) => test(condition, row));
}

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
      or(expression: string) {
        const rest = expression.match(/^status\.neq\.(\w+)/);
        if (rest) statusSaid = `!=${rest[1]}`;
        filters.push(orFilter(expression));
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
        const matched = rows.filter((row) => filters.every((f) => f(row))).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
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

// Second review, finding 20: the database closes an expired offer a little
// after its time. Until then the row still says open or countered.
describe("offers whose time is up but whose row hasn't changed", () => {
  const NOW = Date.parse("2026-12-18T12:00:00.000Z");
  const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
  const base = offers(0, 1)[0];
  const ends = { past: at(-1), now: at(0), future: at(1), never: null };
  const set = (status: string): Row[] => Object.entries(ends).map(([id, expires_at]) => ({ ...base, id, status, expires_at }));
  const ids = (items: { id: string }[]) => items.map((item) => item.id).sort();

  afterEach(() => void vi.useRealTimers());

  it.each([
    ["received", "open", seller],
    ["made", "countered", "buyer-1"],
  ] as const)("second review finding 20: unswept expiries leave the waiting group and remain reachable (%s)", async (role, status, me) => {
    vi.useFakeTimers({ now: NOW });
    const rows = [...set(status), { ...base, id: "swept", status: "expired", expires_at: at(-99) }];
    const load = (params: Parameters<typeof parseOffersParams>[0]) => loadOffersList(fakeClient(rows).client, me, parseOffersParams(params), role);

    const all = await load({});
    expect(all.total).toBe(5);
    expect(ids(all.items.slice(0, 2))).toEqual(["future", "never"]);
    expect(ids(all.items.filter((item) => item.needsYou))).toEqual(["future", "never"]);
    expect(ids(all.items)).toEqual(["future", "never", "now", "past", "swept"]);
    expect(all.items.filter((item) => item.status === "expired").map((item) => item.id).sort()).toEqual(["now", "past", "swept"]);

    expect(ids((await load({ status })).items)).toEqual(["future", "never"]);
    const expired = await load({ status: "expired" });
    expect(ids(expired.items)).toEqual(["now", "past", "swept"]);
    expect(expired.total).toBe(3);
  });

  it("second review finding 20: with 25 waiting and expired ones among them, no offer is missing or shown twice", async () => {
    vi.useFakeTimers({ now: NOW });
    // All made in the same second, so only the id settles their order.
    const rows = Array.from({ length: 60 }, (_, i): Row => ({
      ...base,
      id: `offer-${String(i).padStart(2, "0")}`,
      status: i % 5 === 4 ? "declined" : "open",
      expires_at: i < 29 ? at(5) : at(-5),
    }));
    const { client } = fakeClient(rows);
    const pages = [];
    for (const page of ["1", "2", "3"]) pages.push(await loadOffersList(client, seller, parseOffersParams({ page }), "received"));
    const seen = pages.flatMap((page) => page.items.map((item) => item.id));
    expect(seen).toHaveLength(60);
    expect(new Set(seen).size).toBe(60);
    const waiting = rows.filter((row, i) => row.status === "open" && i < 29).length;
    expect(pages.flatMap((page) => page.items).map((item) => item.needsYou)).toEqual(Array.from({ length: 60 }, (_, i) => i < waiting));
  });

  it("second review finding 21: Selling's link to Made shows the counter that is waiting", async () => {
    vi.useFakeTimers({ now: NOW });
    const { client } = fakeClient([{ ...base, id: "counter", status: "countered", expires_at: at(5) }, { ...base, id: "mine", buyer_id: "someone", status: "open", listings: { ...base.listings, seller_id: "buyer-1" } }]);
    const params = parseOffersParams({ role: "made" });
    const list = await loadOffersList(client, "buyer-1", params, params.role!);
    expect(list.items).toEqual([expect.objectContaining({ id: "counter", needsYou: true })]);
  });
});
