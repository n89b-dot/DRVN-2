import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/seller-page-reads", () => ({ offersWithUnread: async () => new Set<string>() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { fakeClient, offers, seller, type OfferRow as Row } from "../../../../tests/support/offers-table";
import { loadOffersList, offersQuery, parseOffersParams, type OffersListData } from "./offers-list";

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
    expect(ranged).toEqual([[24, 25]]);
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
    expect(ranged).toEqual([[25, 25]]);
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
    // All made in the same second, so only the id settles their order; written in no order.
    const rows = Array.from({ length: 60 }, (_, i): Row => ({
      ...base,
      id: `offer-${String((i * 37) % 60).padStart(2, "0")}`,
      status: i < 45 ? "open" : "declined",
      expires_at: i < 25 ? at(5) : at(-5),
    }));
    const waiting = new Set(rows.slice(0, 25).map((row) => row.id));
    const newest = (held: boolean) => rows.filter((row) => waiting.has(row.id) === held).map((row) => row.id).sort().reverse();
    const { client } = fakeClient(rows);
    const pages = [];
    for (const page of ["1", "2", "3"]) pages.push(await loadOffersList(client, seller, parseOffersParams({ page }), "received"));
    // Page one is exactly what waits; the rest follows, newest first.
    expect(pages.map((page) => page.items.map((item) => item.id))).toEqual([newest(true), newest(false).slice(0, 25), newest(false).slice(25)]);
    expect(pages[0].items.every((item) => item.needsYou)).toBe(true);
    expect(pages.slice(1).flatMap((page) => page.items).some((item) => item.needsYou)).toBe(false);
  });

  /** The link to another page, as the list draws it, read back as the page would. */
  const follow = (list: OffersListData, page: number, role: "received" | "made", status?: string) =>
    parseOffersParams(Object.fromEntries(new URLSearchParams(offersQuery({ ...parseOffersParams({ role, status }), page, at: list.at }))));

  it.each([
    ["its time ran out and the row isn't marked", {}],
    ["its time ran out and the sweep marked it", { status: "expired", responded_at: at(2) }],
    ["someone else bought the part", { status: "expired", responded_at: at(2), expires_at: at(600) }],
  ])("third review finding 11: an offer that ends between two pages moves nothing: %s", async (_case, ended) => {
    for (const [role, status, me] of [["received", "open", seller], ["made", "countered", "buyer-1"]] as const) {
      vi.useFakeTimers({ now: NOW });
      const counter_amount_cents = status === "countered" ? 9000 : null;
      const made = (minute: number) => new Date(Date.UTC(2026, 11, 2, 0, minute)).toISOString();
      const rows = Array.from({ length: 25 }, (_, i): Row => ({ ...base, id: `waiting-${i}`, status, counter_amount_cents, expires_at: i === 0 ? at(1) : at(600), created_at: made(i) }));
      // Declined, and newer than the oldest one waiting.
      rows.push({ ...base, id: "D", status: "declined", created_at: made(30) }, { ...base, id: "older", status: "declined", created_at: made(-30) });
      const { client } = fakeClient(rows);

      const one = await loadOffersList(client, me, parseOffersParams({ role }), role);
      expect(one.items.at(-1)).toMatchObject({ id: "waiting-0", needsYou: true });
      vi.setSystemTime(NOW + 3 * 60_000);
      Object.assign(rows[0], ended);

      const two = await loadOffersList(client, me, follow(one, 2, role), role);
      expect(two.items.map((item) => item.id)).toEqual(["D", "older"]);
      // Chosen by status, the same: still in "open", not yet in "expired".
      expect((await loadOffersList(client, me, { ...follow(one, 2, role, status), page: 2 }, role)).total).toBe(25);
      expect((await loadOffersList(client, me, follow(one, 2, role, "expired"), role)).total).toBe(0);
      // Page one again starts from now: it has ended, and says so.
      const again = await loadOffersList(client, me, parseOffersParams({ role }), role);
      expect(again.items.find((item) => item.id === "waiting-0") ?? (await loadOffersList(client, me, follow(again, 2, role), role)).items.find((item) => item.id === "waiting-0")).toMatchObject({ status: "expired", needsYou: false });
    }
  });

  it("third review finding 11: on a later page an offer that has since ended says so, and a moment from the future or long ago is not kept", async () => {
    vi.useFakeTimers({ now: NOW });
    const rows = Array.from({ length: 26 }, (_, i): Row => ({ ...base, id: `w-${String(i).padStart(2, "0")}`, status: "open", expires_at: i === 0 ? at(1) : at(600) }));
    const { client } = fakeClient(rows);
    const one = await loadOffersList(client, seller, parseOffersParams({}), "received");
    vi.setSystemTime(NOW + 3 * 60_000);
    const two = await loadOffersList(client, seller, follow(one, 2, "received"), "received");
    expect(two.items).toEqual([expect.objectContaining({ id: "w-00", status: "expired", needsYou: false })]);
    for (const wrong of [at(60), at(-60 * 48)]) {
      const list = await loadOffersList(client, seller, parseOffersParams({ page: "2", at: String(Date.parse(wrong)) }), "received");
      expect(list.at).toBe(Date.now());
    }
    expect(parseOffersParams({ page: "2", at: "yesterday" }).at).toBeNull();
  });

  it("third review finding 14: an offer ending within this millisecond is waiting in the pages and on its chip alike", async () => {
    vi.useFakeTimers({ now: NOW });
    const ending = (id: string, fraction: string): Row => ({ ...base, id, status: "open", expires_at: `2026-12-18T12:00:00.${fraction}+00:00` });
    const { client } = fakeClient([ending("after", "0005"), ending("exact", "000000"), ending("before", "0000")]);
    const list = await loadOffersList(client, seller, parseOffersParams({}), "received");
    expect(list.items.map(({ id, status, needsYou }) => [id, status, needsYou])).toEqual([
      ["after", "open", true],
      ["exact", "expired", false],
      ["before", "expired", false],
    ]);
  });
});
