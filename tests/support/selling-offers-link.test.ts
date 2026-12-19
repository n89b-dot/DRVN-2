import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/seller-page-reads", () => ({ offersWithUnread: async () => new Set<string>() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { loadOffersList, parseOffersParams } from "@/app/(product)/offers/offers-list";
import { needsYou } from "@/app/(product)/selling/statements";
import { readOfferAttentionByRole } from "@/lib/shell-counts";
import { fakeClient, offers, type OfferRow as Row } from "./offers-table";

/**
 * Selling's count and link against the Offers list they open, on the same
 * rows. It sits here because it drives two routes, and neither may import
 * the other's code.
 */
describe("Selling's waiting counters and the Offers list", () => {
  const NOW = Date.parse("2026-12-18T12:00:00.000Z");
  const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
  const base = offers(0, 1)[0];

  afterEach(() => void vi.useRealTimers());

  /** Where Selling's Needs you sends the reader for counters, from the real count. */
  async function countersLink(client: never, me: string): Promise<string | null> {
    const { made } = await readOfferAttentionByRole(client, me);
    const said = needsYou({ offers: 0, counters: made, questions: 0, toDispatch: 0 });
    return said.state === "waiting" ? said.items[0].href : null;
  }

  it("second review finding 21: Selling's own link for a waiting counter opens the list that shows it", async () => {
    vi.useFakeTimers({ now: NOW });
    const counter: Row = { ...base, id: "counter", status: "countered", counter_amount_cents: 9000, expires_at: at(5) };
    const { client } = fakeClient([counter, { ...base, id: "mine", buyer_id: "someone", status: "open", listings: { ...base.listings, seller_id: "buyer-1" } }]);
    const href = await countersLink(client, "buyer-1");
    const params = parseOffersParams(Object.fromEntries(new URL(href!, "https://d.example").searchParams));
    const list = await loadOffersList(client, "buyer-1", params, params.role ?? "received");
    expect(list.items).toEqual([expect.objectContaining({ id: "counter", needsYou: true })]);
  });

  it("third review finding 10: a counter on a part its seller paused is in no count and no list, and back in all when the part is", async () => {
    vi.useFakeTimers({ now: NOW });
    const counter: Row = { ...base, id: "counter", status: "countered", counter_amount_cents: 9000, expires_at: at(5), paused: true };
    const { client } = fakeClient([counter]);
    const read = async () => {
      const list = await loadOffersList(client, "buyer-1", parseOffersParams({ role: "made" }), "made");
      return { link: await countersLink(client, "buyer-1"), waiting: list.attention, roleTotal: list.roleTotal, total: list.total, rows: list.items.length };
    };
    expect(await read()).toEqual({ link: null, waiting: 0, roleTotal: 0, total: 0, rows: 0 });
    counter.paused = false;
    expect(await read()).toEqual({ link: "/offers?role=made", waiting: 1, roleTotal: 1, total: 1, rows: 1 });
  });
});
