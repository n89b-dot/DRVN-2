import { describe, expect, it } from "vitest";

import { listingFacts, listingOffersLink, listingState, type ListingRowData } from "./listing-state";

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

describe("a seller's part: its state and its one line of facts (7.2b)", () => {
  it("has one name and one colour for every state, on every list of a seller's own parts", () => {
    const said = (status: string, topOffer: ListingRowData["topOffer"] = null) => listingState({ status, topOffer });
    expect(said("active")).toEqual({ words: "Live", tone: "ok" });
    expect(said("active", { cents: 810000, buyer: "Lena Park" })).toEqual({ words: "Under offer", tone: "info" });
    expect(said("draft")).toEqual({ words: "Draft", tone: "quiet" });
    expect(said("paused")).toEqual({ words: "Paused", tone: "quiet" });
    expect(said("reserved")).toEqual({ words: "Reserved", tone: "warn" });
    expect(said("sold")).toEqual({ words: "Sold", tone: "ok" });
    expect(said("archived")).toEqual({ words: "Withdrawn", tone: "quiet" });
    expect(said("removed")).toEqual({ words: "Removed by DRVN", tone: "danger" });
    // A list that doesn't read offers (the garage) still gets the one set of names.
    expect(listingState({ status: "reserved" })).toEqual({ words: "Reserved", tone: "warn" });
  });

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
