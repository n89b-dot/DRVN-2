import { describe, expect, it } from "vitest";

import { listingFacts, listingOffersLink, listingState, questionAlert, sourceCarOf, topLiveOffer, type ListingRowData } from "./listing-view";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const row = (over: Partial<ListingRowData>): ListingRowData => ({
  id: "l1",
  title: "992 GT3 centre-lock wheels",
  cover: null,
  status: "active",
  priceCents: 740000,
  views: 1032,
  watchers: 41,
  topOffer: null,
  expiresAt: null,
  hasOffers: false,
  version: "2026-12-17T10:00:00+00:00",
  unansweredQuestions: 0,
  sale: null,
  ...over,
});

describe("My listings: a row's state and its one line of facts (7.2b)", () => {
  it("says Withdrawn, never Archived, and each state in its colour", () => {
    expect(listingState(row({ status: "archived" }))).toEqual({ words: "Withdrawn", tone: "quiet" });
    expect(listingState(row({ topOffer: { cents: 810000, buyer: "Lena Park" } }))).toEqual({ words: "Under offer", tone: "info" });
    expect(listingState(row({}))).toEqual({ words: "Live", tone: "ok" });
    expect(listingState(row({ status: "reserved" })).tone).toBe("warn");
    expect(listingState(row({ status: "removed" }))).toEqual({ words: "Removed by DRVN", tone: "danger" });
  });

  it("puts the top offer, who made it and when it ends first, said once", () => {
    const said = listingFacts(row({ topOffer: { cents: 810000, buyer: "Lena Park" }, expiresAt: "2026-12-17T09:30:00Z", views: 214, watchers: 18 }), NOW, "UTC");
    expect(said.offer).toEqual({ cents: "$8,100", buyer: "Lena Park" });
    expect(said.facts).toEqual(["ends in 21 hours", "214 views", "18 watching"]);
  });

  it("counts views and watchers in words, and questions waiting", () => {
    expect(listingFacts(row({ unansweredQuestions: 1 }), NOW, "UTC").facts).toEqual(["1,032 views", "41 watching", "1 question to answer"]);
    expect(listingFacts(row({ views: 1, watchers: 0 }), NOW, "UTC").facts).toEqual(["1 view"]);
  });

  it("says what a sold, withdrawn or removed listing is, and a sale off DRVN as one", () => {
    expect(listingFacts(row({ status: "sold", sale: { orderId: "o1", at: "2026-12-03T15:00:00Z", cents: 130000 } }), NOW, "UTC").facts).toEqual(["Sold Dec 3 for $1,300"]);
    expect(listingFacts(row({ status: "sold" }), NOW, "UTC").facts).toEqual(["Sold off DRVN"]);
    expect(listingFacts(row({ status: "archived", hasOffers: true }), NOW, "UTC").facts).toEqual(["Off the market", "its offers ended and the buyers were told"]);
    expect(listingFacts(row({ status: "archived" }), NOW, "UTC").facts).toEqual(["Off the market"]);
    expect(listingFacts(row({ status: "removed" }), NOW, "UTC").facts[0]).toMatch(/the notice says why/);
  });

  it("claims nothing it couldn't read: no sale off DRVN, no ended offers", () => {
    expect(listingFacts(row({ status: "sold", sale: "unread" }), NOW, "UTC").facts).toEqual([]);
    expect(listingFacts(row({ status: "archived", hasOffers: null }), NOW, "UTC").facts).toEqual(["Off the market"]);
  });
});

describe("questionAlert", () => {
  it("names a part only when its questions are all of them", () => {
    expect(questionAlert(1, [{ id: "l1", title: "KW V3 kit", count: 1 }])).toEqual({ words: "A buyer asked about the KW V3 kit.", href: "/listings/l1", button: "Answer it" });
    expect(questionAlert(3, [{ id: "l1", title: "KW V3 kit", count: 3 }])?.words).toBe("Buyers asked about the KW V3 kit.");
    expect(questionAlert(3, [{ id: "l1", title: "KW V3 kit", count: 1 }])?.words).toBe("Buyers asked about your listings.");
    expect(questionAlert(3, [{ id: "l1", title: "A", count: 2 }, { id: "l2", title: "B", count: 1 }])).toMatchObject({ href: "/listings/l1", button: "Answer them" });
  });

  it("always gives a way to it, and is singular for one", () => {
    expect(questionAlert(1, [])).toEqual({ words: "A buyer asked about one of your listings.", href: "/notifications", button: "Answer it" });
    expect(questionAlert(0, [])).toBeNull();
  });
});

describe("topLiveOffer: one offer's amount, buyer and end", () => {
  const offer = (buyer: string, cents: number, ends: string, over: Partial<{ status: string; counter_amount_cents: number | null }> = {}) => ({
    buyer_id: buyer,
    amount_cents: cents,
    counter_amount_cents: null,
    status: "open",
    expires_at: ends,
    ...over,
  });

  it("takes the end from the highest offer, not the earliest of all of them", () => {
    const top = topLiveOffer([offer("low", 50000, "2026-12-17T09:00:00Z"), offer("high", 80000, "2026-12-19T09:00:00Z")], NOW);
    expect(top).toMatchObject({ buyer_id: "high", expires_at: "2026-12-19T09:00:00Z" });
  });

  it("counts a counter's amount, leaves out offers that ended, and of equal ones takes the one ending first", () => {
    const top = topLiveOffer([
      offer("gone", 99000, "2026-12-17T09:00:00Z", { status: "declined" }),
      offer("countered", 60000, "2026-12-20T09:00:00Z", { status: "countered", counter_amount_cents: 75000 }),
      offer("same-later", 75000, "2026-12-21T09:00:00Z"),
    ], NOW);
    expect(top?.buyer_id).toBe("countered");
    expect(topLiveOffer([offer("ended", 1, "x", { status: "accepted" })], NOW)).toBeNull();
  });

  it("leaves out an offer whose end has passed, though it is still open in the database (round 9, 18)", () => {
    const top = topLiveOffer([offer("expired", 90000, "2026-12-16T11:00:00Z"), offer("live", 60000, "2026-12-18T09:00:00Z")], NOW);
    expect(top?.buyer_id).toBe("live");
  });
});

describe("listingOffersLink: a row always leads to its offers (round 9, 8)", () => {
  it("says See the offer while a live one waits on an active part", () => {
    expect(listingOffersLink(row({ topOffer: { cents: 1, buyer: "Lena" }, hasOffers: true }))).toEqual({ label: "See the offer", href: "/offers?role=received&listing=l1" });
  });
  it("still leads to the settled ones, filtered to this part, once nothing is live", () => {
    expect(listingOffersLink(row({ status: "sold", hasOffers: true }))).toEqual({ label: "See its offers", href: "/offers?role=received&listing=l1" });
    expect(listingOffersLink(row({ status: "archived", hasOffers: null }))?.label).toBe("See its offers");
  });
  it("offers nothing for a part that never had an offer", () => {
    expect(listingOffersLink(row({ hasOffers: false }))).toBeNull();
  });
});

describe("sourceCarOf: the car a part came off, named on its row (round 9, 7)", () => {
  it("names the member's car in full, wrapping words and all", () => {
    expect(sourceCarOf({ slug: "m3", year: 2003, make: "BMW", model: "M3" })).toEqual({ slug: "m3", title: "2003 BMW M3" });
  });
  it("names nothing when no car is linked", () => {
    expect(sourceCarOf(null)).toBeNull();
  });
});
