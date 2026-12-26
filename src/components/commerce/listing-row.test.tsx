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
 * read-only in the garage (Neil's rulings of 26 December 2026).
 */

const NOW = Date.parse("2026-12-16T12:00:00Z");
const LONG_TITLE = "Eventuri carbon fibre intake with the heat shield and both cone filters, Mk7.5 R";
const LONG_CAR = { slug: "genesis-coupe", title: "2013 Hyundai Genesis Coupe 3.8 R-Spec" };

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
  sourceCar: null,
  delivery: "+ $85 shipping · Pickup available",
  ...over,
});

const MORE = <button type="button">More for it</button>;
const draw = (over: Partial<ListingRowData> = {}) => renderToStaticMarkup(<ListingRow row={part(over)} now={NOW} timeZone="UTC" more={MORE} />);
const chip = (tone: string, words: string) => `<span class="statusword statusword--${tone}"><span class="said"><span class="said__now">${words}</span></span></span>`;
const links = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)].map((m) => m[1]);
const buttons = (html: string) => [...html.matchAll(/<a [^>]*class="btn[^"]*"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);

describe("ListingRow: a seller's own part is one row", () => {
  it("says every state in the one set of words and colours", () => {
    const said: [Partial<ListingRowData>, string, string][] = [
      [{}, "ok", "Live"],
      [{ topOffer: { cents: 165000, buyer: "Lena Park" }, hasOffers: true }, "info", "Under offer"],
      [{ status: "draft" }, "quiet", "Draft"],
      [{ status: "paused" }, "quiet", "Paused"],
      [{ status: "reserved" }, "warn", "Reserved"],
      [{ status: "sold" }, "ok", "Sold"],
      [{ status: "archived" }, "quiet", "Withdrawn"],
      [{ status: "removed" }, "danger", "Removed by DRVN"],
    ];
    for (const [over, tone, words] of said) {
      const html = draw(over);
      expect(html, words).toContain(chip(tone, words));
      expect(html, words).not.toContain("Archived");
    }
  });

  it("opens the part from its photo and its title, and a draft's editor", () => {
    const live = draw();
    expect(live).toContain('<a href="/listings/l1" class="order__img">');
    expect(live).toContain('<a href="/listings/l1" class="listingrow__title">KW V3 coilover kit</a>');
    const draft = draw({ status: "draft" });
    expect(draft).toContain('<a href="/listings/l1/edit" class="order__img">');
    expect(draft).toContain('<a href="/listings/l1/edit" class="listingrow__title">KW V3 coilover kit</a>');
    expect(links(draft)).not.toContain("/listings/l1");
  });

  it("a part DRVN removed opens nothing: only the notice", () => {
    const html = draw({ status: "removed" });
    expect(links(html)).toEqual(["/notifications"]);
    expect(html).toContain('<span class="listingrow__title">KW V3 coilover kit</span>');
  });

  it("offers the same buttons for a state, whatever page draws it", () => {
    expect(buttons(draw())).toEqual(["Edit"]);
    expect(buttons(draw({ topOffer: { cents: 165000, buyer: "Lena Park" }, hasOffers: true }))).toEqual(["See the offer", "Edit"]);
    expect(buttons(draw({ status: "draft" }))).toEqual(["Edit"]);
    expect(buttons(draw({ status: "paused", hasOffers: true }))).toEqual(["See its offers", "Edit"]);
    expect(buttons(draw({ status: "reserved" }))).toEqual([]);
    expect(buttons(draw({ status: "sold", hasOffers: true, sale: { orderId: "o1", at: "2026-12-03T15:00:00Z", cents: 165000 } }))).toEqual(["See its offers", "See the order"]);
    expect(buttons(draw({ status: "archived" }))).toEqual([]);
    expect(buttons(draw({ status: "removed" }))).toEqual(["Read the notice"]);
  });

  it("draws the page's More only in the states that have one", () => {
    for (const status of ["active", "paused", "archived", "draft"]) expect(draw({ status }), status).toContain('<span class="order__more"><button type="button">More for it</button></span>');
    for (const status of ["reserved", "sold", "removed"]) expect(draw({ status }), status).not.toContain("order__more");
    // A reserved part with no offers has nothing under its words at all.
    expect(draw({ status: "reserved" })).not.toContain("order__below");
  });

  it("says the facts, how it ships and the car it came off, each on its own line", () => {
    const html = draw({ topOffer: { cents: 165000, buyer: "Lena Park" }, expiresAt: "2026-12-17T09:30:00Z", hasOffers: true, unansweredQuestions: 1, sourceCar: LONG_CAR });
    expect(html).toContain('<span>Top offer <b class="font-semibold text-ink">$1,650</b> from Lena Park · ends in 21 hours · 214 views · 18 watching · 1 question to answer</span>');
    expect(html).toContain("<span>+ $85 shipping · Pickup available</span>");
    expect(html).toMatch(/<span>From your <a [^>]*href="\/cars\/genesis-coupe"[^>]*>2013 Hyundai Genesis Coupe 3\.8 R-Spec<\/a><\/span>/);
    // How it ships is said while the part is, or can go back, for sale.
    for (const status of ["sold", "archived", "removed"]) expect(draw({ status }), status).not.toContain("Pickup available");
    // Nothing known to say (a sale whose order couldn't be read): no empty line.
    expect(draw({ status: "sold", sale: "unread", delivery: null })).toContain(`<span class="listingrow__lines"><span>${chip("ok", "Sold")}</span></span>`);
  });

  it("keeps a long title, a long car name and a price in the thousands inside the row's own pieces", () => {
    const html = draw({ title: LONG_TITLE, priceCents: 1250000, sourceCar: LONG_CAR });
    // The title is the piece that clips at two lines; the price is beside it, never inside it.
    expect(html).toContain(`<span class="listingrow__head"><a href="/listings/l1" class="listingrow__title">${LONG_TITLE}</a><span class="listingrow__price">$12,500</span></span>`);
    // The buttons are one group that wraps, with More after it.
    expect(html).toMatch(/<div class="order__below"><span class="listingrow__actions">.*<\/span><span class="order__more">/);
  });

  it("is a list item where the page asks, and carries the part's id for a list that narrows", () => {
    const html = renderToStaticMarkup(<ListingRow as="li" row={part()} now={NOW} timeZone="UTC" />);
    expect(html.startsWith('<li class="order listingrow" data-testid="object-row" data-key="l1">')).toBe(true);
  });
});

describe("ListingRow readOnly: the garage's form of the same row", () => {
  const readOnly = (status: string, over: { topOffer?: ListingRowData["topOffer"] } = {}) =>
    renderToStaticMarkup(<ListingRow readOnly row={{ id: "l1", title: LONG_TITLE, cover: null, status, priceCents: 1250000, ...over }} />);

  it("is one link to the part, with its price and its state and nothing to press", () => {
    const html = readOnly("active");
    expect(html.startsWith('<a href="/listings/l1" class="order listingrow" data-testid="object-row" data-key="l1">')).toBe(true);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("order__below");
    expect(html).not.toContain("btn");
    expect(html).toContain(`<span class="listingrow__title">${LONG_TITLE}</span><span class="listingrow__price">$12,500</span>`);
    expect(html).toContain(chip("ok", "Live"));
    // No facts: the list that draws it reads none.
    expect(html).not.toContain("views");
  });

  it("uses the same state words, and a draft still opens its editor", () => {
    expect(readOnly("reserved")).toContain(chip("warn", "Reserved"));
    expect(readOnly("archived")).toContain(chip("quiet", "Withdrawn"));
    expect(readOnly("active", { topOffer: { cents: 1, buyer: "Lena" } })).toContain(chip("info", "Under offer"));
    expect(readOnly("draft").startsWith('<a href="/listings/l1/edit"')).toBe(true);
  });

  it("names the car in words, never as a second link inside the row's link", () => {
    const html = renderToStaticMarkup(<ListingRow readOnly row={{ id: "l1", title: "Seat", cover: null, status: "active", priceCents: 95000, sourceCar: LONG_CAR }} />);
    expect(html).toContain("<span>From your 2013 Hyundai Genesis Coupe 3.8 R-Spec</span>");
    expect(html.match(/<a /g)).toHaveLength(1);
  });
});
