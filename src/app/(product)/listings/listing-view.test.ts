import { describe, expect, it } from "vitest";

import { listingFacts, listingState, type ListingRowData } from "./listing-view";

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
    expect(listingFacts(row({ status: "sold", sale: { orderId: "o1", at: "2026-12-03T15:00:00Z", cents: 130000 } }), NOW, "UTC").facts).toEqual(["Sold 3 Dec for $1,300"]);
    expect(listingFacts(row({ status: "sold" }), NOW, "UTC").facts).toEqual(["Sold off DRVN"]);
    expect(listingFacts(row({ status: "archived", hasOffers: true }), NOW, "UTC").facts).toEqual(["Off the market", "its offers ended and the buyers were told"]);
    expect(listingFacts(row({ status: "archived" }), NOW, "UTC").facts).toEqual(["Off the market"]);
    expect(listingFacts(row({ status: "removed" }), NOW, "UTC").facts[0]).toMatch(/the notice says why/);
  });
});
