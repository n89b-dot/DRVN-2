import { describe, expect, it } from "vitest";

import { listingFacts, listingState, listingStep, type ListingRowData } from "./listing-state";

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

describe("a seller's part: its state and its one line of news (7.2b)", () => {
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

  it("puts the top offer, who made it and when it ends first, said once; the counts give way to it", () => {
    const said = listingFacts(row({ topOffer: { cents: 810000, buyer: "Lena Park" }, expiresAt: "2026-12-17T09:30:00Z", views: 214, watchers: 18, unansweredQuestions: 1 }), NOW, "UTC");
    expect(said.offer).toEqual({ cents: "$8,100", buyer: "Lena Park" });
    expect(said.news).toEqual(["ends in 21 hours", "1 question to answer"]);
    expect(said.counts).toEqual([]);
  });

  it("counts views and watchers in words, apart from the news; questions waiting are news", () => {
    expect(listingFacts(row({ unansweredQuestions: 1 }), NOW, "UTC")).toEqual({ offer: null, news: ["1 question to answer"], counts: ["1,032 views", "41 watching"] });
    expect(listingFacts(row({ unansweredQuestions: 2 }), NOW, "UTC").news).toEqual(["2 questions to answer"]);
    expect(listingFacts(row({ views: 1, watchers: 0 }), NOW, "UTC")).toEqual({ offer: null, news: [], counts: ["1 view"] });
  });

  it("says why a part is not on the market, in a few words", () => {
    expect(listingFacts(row({ status: "draft" }), NOW, "UTC").news).toEqual(["Not public"]);
    expect(listingFacts(row({ status: "paused" }), NOW, "UTC").news).toEqual(["Hidden from the market"]);
    expect(listingFacts(row({ status: "reserved" }), NOW, "UTC").news).toEqual(["A buyer is paying for it now"]);
    // Views and watchers are said only of a part that is for sale.
    for (const status of ["draft", "paused", "reserved", "sold", "archived", "removed"]) expect(listingFacts(row({ status }), NOW, "UTC").counts, status).toEqual([]);
  });

  it("says what a sold, withdrawn or removed listing is, and a sale off DRVN as one", () => {
    expect(listingFacts(row({ status: "sold", sale: { orderId: "o1", at: "2026-12-03T15:00:00Z", cents: 130000 } }), NOW, "UTC").news).toEqual(["Sold Dec 3 for $1,300"]);
    expect(listingFacts(row({ status: "sold" }), NOW, "UTC").news).toEqual(["Sold off DRVN"]);
    expect(listingFacts(row({ status: "archived", hasOffers: true }), NOW, "UTC").news).toEqual(["Off the market", "its offers ended and the buyers were told"]);
    expect(listingFacts(row({ status: "archived" }), NOW, "UTC").news).toEqual(["Off the market"]);
    expect(listingFacts(row({ status: "removed" }), NOW, "UTC").news[0]).toMatch(/the notice says why/);
  });

  it("claims nothing it couldn't read: no sale off DRVN, no ended offers", () => {
    expect(listingFacts(row({ status: "sold", sale: "unread" }), NOW, "UTC").news).toEqual([]);
    expect(listingFacts(row({ status: "archived", hasOffers: null }), NOW, "UTC").news).toEqual(["Off the market"]);
  });
});

describe("listingStep: the one thing to do next, the row's only button", () => {
  it("answers a waiting offer first, in the black button", () => {
    expect(listingStep(row({ topOffer: { cents: 1, buyer: "Lena" }, hasOffers: true }))).toEqual({ label: "See the offer", href: "/offers?role=received&listing=l1", primary: true });
  });
  it("finishes a draft, opens a sold part's order, reads a removed part's notice", () => {
    expect(listingStep(row({ status: "draft" }))).toEqual({ label: "Finish listing", href: "/listings/l1/edit" });
    expect(listingStep(row({ status: "sold", sale: { orderId: "o1", at: "2026-12-03T15:00:00Z", cents: 1 } }))).toEqual({ label: "See the order", href: "/orders/o1" });
    expect(listingStep(row({ status: "removed" }))).toEqual({ label: "Read the notice", href: "/notifications" });
  });
  it("is nothing when there is nothing to do: a live part, a paused one, a reserved one, a sale with no order to open", () => {
    for (const status of ["active", "paused", "reserved", "archived"]) expect(listingStep(row({ status })), status).toBeNull();
    expect(listingStep(row({ status: "sold" }))).toBeNull();
    expect(listingStep(row({ status: "sold", sale: "unread" }))).toBeNull();
    // An offer the page read on a part that is no longer live is not answered from here.
    expect(listingStep(row({ status: "paused", topOffer: { cents: 1, buyer: "Lena" } }))).toBeNull();
  });
});
