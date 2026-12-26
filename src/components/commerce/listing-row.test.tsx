import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { ListingRow } = await import("./listing-row");
type ListingRowData = import("./listing-state").ListingRowData;

/**
 * One row for a seller's own part, on Selling and My listings alike, and
 * read-only in the garage (Neil's rulings of 26 December 2026): a quiet row
 * with at most one button, the next step.
 */

const NOW = Date.parse("2026-12-16T12:00:00Z");
const LONG_TITLE = "Eventuri carbon fibre intake with the heat shield and both cone filters, Mk7.5 R";

const part = (over: Partial<ListingRowData> = {}): ListingRowData => ({
  id: "l1",
  title: "KW V3 coilover kit",
  cover: null,
  status: "active",
  priceCents: 189500,
  views: 214,
  watchers: 18,
  topOffer: null,
  expiresAt: null,
  hasOffers: false,
  version: "2026-12-16T10:00:00+00:00",
  unansweredQuestions: 0,
  sale: null,
  ...over,
});

const MORE = <button type="button">More for it</button>;
const draw = (over: Partial<ListingRowData> = {}) => renderToStaticMarkup(<ListingRow row={part(over)} now={NOW} timeZone="UTC" more={MORE} />);
const chip = (tone: string, words: string) => `<span class="statusword statusword--${tone}"><span class="said"><span class="said__now">${words}</span></span></span>`;
const links = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)].map((m) => m[1]);
const buttons = (html: string) => [...html.matchAll(/<a [^>]*class="(btn[^"]*)"[^>]*>([^<]+)<\/a>/g)].map((m) => m[2]);
const OFFER = { topOffer: { cents: 165000, buyer: "Lena Park" }, hasOffers: true } as const;
const SALE = { orderId: "o1", at: "2026-12-03T15:00:00Z", cents: 165000 };

describe("ListingRow: a seller's own part is one quiet row", () => {
  it("says every state in the one set of words and colours, beside the asking price", () => {
    const said: [Partial<ListingRowData>, string, string][] = [
      [{}, "ok", "Live"],
      [OFFER, "info", "Under offer"],
      [{ status: "draft" }, "quiet", "Draft"],
      [{ status: "paused" }, "quiet", "Paused"],
      [{ status: "reserved" }, "warn", "Reserved"],
      [{ status: "sold" }, "ok", "Sold"],
      [{ status: "archived" }, "quiet", "Withdrawn"],
      [{ status: "removed" }, "danger", "Removed by DRVN"],
    ];
    for (const [over, tone, words] of said) {
      const html = draw(over);
      expect(html, words).toContain(`<span class="listingrow__now"><span class="listingrow__price">$1,895</span><span class="listingrow__state">${chip(tone, words)}</span></span>`);
      expect(html, words).not.toContain("Archived");
    }
  });

  it("opens the part from its photo and its title, and a draft's editor", () => {
    const live = draw();
    expect(live).toContain('<a href="/listings/l1" class="listingrow__img">');
    expect(live).toContain('<a href="/listings/l1" class="order__name hover:text-ink listingrow__title">KW V3 coilover kit</a>');
    const draft = draw({ status: "draft" });
    expect(draft).toContain('<a href="/listings/l1/edit" class="listingrow__img">');
    expect(draft).toContain('<a href="/listings/l1/edit" class="order__name hover:text-ink listingrow__title">KW V3 coilover kit</a>');
    expect(links(draft)).not.toContain("/listings/l1");
  });

  it("a part DRVN removed opens nothing: only the notice", () => {
    const html = draw({ status: "removed" });
    expect(links(html)).toEqual(["/notifications"]);
    expect(html).toContain('<p class="order__name listingrow__title">KW V3 coilover kit</p>');
  });

  it("has at most one button, the next step, the same for a state whatever page draws it", () => {
    expect(buttons(draw())).toEqual([]);
    expect(buttons(draw(OFFER))).toEqual(["See the offer"]);
    expect(buttons(draw({ status: "draft" }))).toEqual(["Finish listing"]);
    expect(buttons(draw({ status: "paused", hasOffers: true }))).toEqual([]);
    expect(buttons(draw({ status: "reserved", hasOffers: true }))).toEqual([]);
    expect(buttons(draw({ status: "sold", hasOffers: true, sale: SALE }))).toEqual(["See the order"]);
    expect(buttons(draw({ status: "sold" }))).toEqual([]);
    expect(buttons(draw({ status: "archived" }))).toEqual([]);
    expect(buttons(draw({ status: "removed" }))).toEqual(["Read the notice"]);
    // Edit and the part's past offers are in its More, never on the row.
    for (const status of ["active", "draft", "paused", "reserved", "sold", "archived", "removed"]) {
      expect(draw({ status, hasOffers: true }), status).not.toMatch(/>(Edit|See its offers)</);
    }
  });

  it("only an offer waiting on the seller gets the black button", () => {
    expect(draw(OFFER)).toMatch(/<a href="\/offers\?role=received&amp;listing=l1" class="btn btn--live[^"]*">See the offer<\/a>/);
    expect(draw({ status: "draft" })).not.toContain("btn--live");
    expect(draw({ status: "sold", sale: SALE })).toMatch(/<a href="\/orders\/o1" class="btn[^"]*">See the order<\/a>/);
    expect(draw({ status: "sold", sale: SALE })).not.toContain("btn--live");
  });

  it("draws whatever More the page gives it, in every state, and no empty space without one", () => {
    for (const status of ["active", "draft", "paused", "reserved", "sold", "archived", "removed"]) {
      expect(draw({ status }), status).toContain('<span class="listingrow__more"><button type="button">More for it</button></span>');
    }
    expect(renderToStaticMarkup(<ListingRow row={part()} now={NOW} timeZone="UTC" />)).not.toContain("listingrow__more");
  });

  it("says one grey line of news: the top offer in bold, who made it, when it ends, questions to answer", () => {
    const html = draw({ ...OFFER, expiresAt: "2026-12-17T09:30:00Z", unansweredQuestions: 1 });
    expect(html).toContain('<p class="order__meta listingrow__news">Top offer <b class="font-semibold text-ink">$1,650</b> from Lena Park · ends in 21 hours · 1 question to answer</p>');
    expect(html).not.toContain("views");
    expect(draw(OFFER)).toContain('<p class="order__meta listingrow__news">Top offer <b class="font-semibold text-ink">$1,650</b> from Lena Park</p>');
    expect(draw({ status: "paused" })).toContain('<p class="order__meta listingrow__news">Hidden from the market</p>');
    expect(draw({ status: "sold", sale: SALE })).toContain('<p class="order__meta listingrow__news">Sold Dec 3 for $1,650</p>');
  });

  it("says views and watchers only when there is no news, as a line the narrow row leaves out", () => {
    expect(draw()).toContain('<p class="order__meta listingrow__news listingrow__counts">214 views · 18 watching</p>');
    expect(draw({ unansweredQuestions: 2 })).toContain('<p class="order__meta listingrow__news">2 questions to answer</p>');
    expect(draw({ unansweredQuestions: 2 })).not.toContain("listingrow__counts");
    // Nothing known to say (a sale whose order couldn't be read): no empty line.
    expect(draw({ status: "sold", sale: "unread" })).not.toContain("listingrow__news");
  });

  it("does not say how it ships or which car it came off (Neil, 26 December 2026)", () => {
    for (const status of ["active", "draft", "paused", "reserved", "sold", "archived", "removed"]) {
      const html = draw({ status, hasOffers: true });
      expect(html, status).not.toMatch(/shipping|Pickup|Delivery|From your/i);
    }
  });

  it("keeps a long title and a price in the thousands in pieces of their own", () => {
    const html = draw({ title: LONG_TITLE, priceCents: 1250000 });
    // The title is the piece that clips at two lines; the price is its own piece, never inside it.
    expect(html).toContain(`listingrow__title">${LONG_TITLE}</a><span class="listingrow__now"><span class="listingrow__price">$12,500</span>`);
  });

  it("is a list item where the page asks, sized by its own width, and carries the part's id for a list that narrows", () => {
    const html = renderToStaticMarkup(<ListingRow as="li" row={part()} now={NOW} timeZone="UTC" />);
    expect(html.startsWith('<li class="listingrow" data-testid="listing-row" data-key="l1"><div class="listingrow__in">')).toBe(true);
    expect(html.endsWith("</div></li>")).toBe(true);
  });
});

describe("ListingRow readOnly: the garage's form of the same row", () => {
  const readOnly = (status: string, over: { topOffer?: ListingRowData["topOffer"] } = {}) =>
    renderToStaticMarkup(<ListingRow readOnly row={{ id: "l1", title: LONG_TITLE, cover: null, status, priceCents: 1250000, ...over }} />);

  it("is one link to the part, with its price and its state and nothing to press", () => {
    const html = readOnly("active");
    expect(html.startsWith('<a href="/listings/l1" class="listingrow listingrow--link" data-testid="listing-row" data-key="l1"><span class="listingrow__in listingrow__in--link">')).toBe(true);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("btn");
    expect(html).not.toContain("<div");
    expect(html).not.toMatch(/<p[ >]/);
    expect(html).toContain(`<span class="order__name listingrow__title">${LONG_TITLE}</span><span class="listingrow__now"><span class="listingrow__price">$12,500</span>`);
    expect(html).toContain(chip("ok", "Live"));
    // No news: the list that draws it reads none.
    expect(html).not.toContain("listingrow__news");
    expect(html).not.toContain("views");
  });

  it("uses the same state words, and a draft still opens its editor", () => {
    expect(readOnly("reserved")).toContain(chip("warn", "Reserved"));
    expect(readOnly("archived")).toContain(chip("quiet", "Withdrawn"));
    expect(readOnly("active", { topOffer: { cents: 1, buyer: "Lena" } })).toContain(chip("info", "Under offer"));
    expect(readOnly("draft")).toContain('href="/listings/l1/edit"');
  });

  it("a part DRVN removed is no link at all", () => {
    const html = readOnly("removed");
    expect(html.startsWith('<span class="listingrow listingrow--link"')).toBe(true);
    expect(html).not.toContain("<a ");
  });
});
