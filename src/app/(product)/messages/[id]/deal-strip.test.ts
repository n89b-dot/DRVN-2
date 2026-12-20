import { describe, expect, it } from "vitest";

import type { Deal } from "@/features/commerce/deals";

import { amountShownInThread, stripDeals } from "./deal-strip";

const offer = (n: number, active = true) => ({ key: `offer:o${n}`, active }) as Deal;

describe("a conversation's deals: the header, and the amounts in the thread", () => {
  it("the header holds three open deals at most", () => {
    expect(stripDeals([offer(1), offer(2), offer(3), offer(4)]).map((d) => d.key)).toEqual(["offer:o1", "offer:o2", "offer:o3"]);
  });

  it("an offer in the header has its amount there, not again in the thread", () => {
    expect(amountShownInThread("o2", [offer(1), offer(2), offer(3), offer(4)])).toBe(false);
  });

  it("an open offer the header leaves out says its amount in the thread, where it is decided", () => {
    expect(amountShownInThread("o4", [offer(1), offer(2), offer(3), offer(4)])).toBe(true);
  });
});
