import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OffersAttention, OffersListPane, offersQuery, offersPageRanges, parseOffersParams, type OffersListData } from "./offers-list";

const empty: OffersListData = {
  role: "received",
  failed: false,
  items: [],
  total: 0,
  roleTotal: 0,
  attention: 0,
  scopedTitle: null,
  at: Date.parse("2026-12-18T12:00:00.000Z"),
};

/** A failed read is never an empty page (6.4d). */
describe("the offers list when a read fails", () => {
  it("a list that couldn't be read says so, never 'No offers yet'", () => {
    const html = renderToStaticMarkup(<OffersListPane data={{ ...empty, failed: true }} params={parseOffersParams({})} />);
    // The block every member list shows (B15), with its one way to try again.
    expect(html).toContain('<div class="undrawn"><h3>We couldn&#x27;t load your offers just now</h3>');
    expect(html).toMatch(/<a class="btn" href="\/offers\?role=received">Try again<\/a>/);
    expect(html).not.toContain("No offers yet");
  });

  it("C2: with no offers yet, the first step is the one black button; a filter's way out stays grey", () => {
    const received = renderToStaticMarkup(<OffersListPane data={empty} params={parseOffersParams({})} />);
    expect(received).toMatch(/<a class="btn btn--live" href="\/listings">My listings<\/a>/);
    const made = renderToStaticMarkup(<OffersListPane data={{ ...empty, role: "made" }} params={parseOffersParams({ role: "made" })} />);
    expect(made).toMatch(/<a class="btn btn--live" href="\/marketplace">Browse the marketplace<\/a>/);
    const filtered = renderToStaticMarkup(<OffersListPane data={{ ...empty, roleTotal: 3 }} params={parseOffersParams({ status: "accepted" })} />);
    expect(filtered).toMatch(/<a class="btn" href="[^"]*">Show all offers<\/a>/);
    expect(filtered).not.toContain("btn--live");
  });

  it("a count that couldn't be read says so, never nothing waiting", () => {
    const html = renderToStaticMarkup(<OffersAttention waiting={null} />);
    expect(html).toContain("Couldn&#x27;t load what&#x27;s waiting on you");
    expect(html).not.toContain("waiting on you</strong>");
    expect(renderToStaticMarkup(<OffersAttention waiting={0} />)).toBe("");
    expect(renderToStaticMarkup(<OffersAttention waiting={3} />)).toContain("3 waiting on you");
  });
});

/** The list keeps its state in the URL, beside an open offer too. */
describe("the list's state", () => {
  it("reads only well-formed values", () => {
    expect(parseOffersParams({ role: "made", status: "open", listing: "not-a-uuid", page: "2" })).toEqual({
      role: "made",
      status: "open",
      listing: null,
      page: 2,
      at: null,
    });
    expect(parseOffersParams({ role: "sideways", status: "lost" })).toEqual({ role: null, status: null, listing: null, page: 1, at: null });
  });

  it("has at most one Ask your agent, in the list's head, and none unless asked for (6.4e)", () => {
    const item = {
      id: "o1",
      title: "Big brake kit",
      cover: null,
      askingCents: 145000,
      name: "Sam",
      amountCents: 130000,
      counterCents: null,
      status: "open",
      createdAt: "2026-12-16T10:00:00Z",
      expiresAt: null,
      unread: false,
      needsYou: true,
    };
    const data = { ...empty, total: 2, roleTotal: 2, items: [item, { ...item, id: "o2" }] };
    const asks = (html: string) => html.match(/Ask your agent/g)?.length ?? 0;
    expect(asks(renderToStaticMarkup(<OffersListPane data={data} params={parseOffersParams({})} />))).toBe(0);
    const all = renderToStaticMarkup(<OffersListPane data={data} params={parseOffersParams({})} ask />);
    expect(asks(all)).toBe(1);
    expect(all).toContain('href="/agent"');
    const listing = "6f1b3c1e-1111-4222-8333-944455556666";
    const scoped = renderToStaticMarkup(<OffersListPane data={data} params={parseOffersParams({ listing })} ask />);
    expect(asks(scoped)).toBe(1);
    expect(scoped).toContain(`href="/agent?about=listing:${listing}"`);
  });

  it("third review finding 11: links to later pages carry the moment; page one and the filters start from now", () => {
    const item = { id: "o1", title: "Big brake kit", cover: null, askingCents: 145000, name: "Sam", amountCents: 130000, counterCents: null, status: "open", createdAt: "2026-12-16T10:00:00Z", expiresAt: null, unread: false, needsYou: true };
    const data = { ...empty, total: 60, roleTotal: 60, items: [item] };
    const draw = (page: string) => renderToStaticMarkup(<OffersListPane data={data} params={parseOffersParams({ role: "received", page, at: String(empty.at) })} />);
    const one = draw("1");
    expect(one).toContain(`href="/offers?role=received&amp;page=2&amp;at=${empty.at}"`);
    expect(one).toContain('href="/offers/o1?role=received"');
    const two = draw("2");
    expect(two).toContain(`href="/offers?role=received&amp;page=3&amp;at=${empty.at}"`);
    expect(two).toContain(`href="/offers/o1?role=received&amp;page=2&amp;at=${empty.at}"`);
    expect(two).toMatch(/rel="prev" href="\/offers\?role=received"/);
    expect(two).toContain('href="/offers?role=made"');
    expect(two).toContain('href="/offers?role=received&amp;status=open"');
  });

  it("every row and filter beside an open offer carries the list's state", () => {
    const params = parseOffersParams({ role: "received", status: "open", page: "1" });
    expect(offersQuery(params)).toBe("?role=received&status=open");
    const html = renderToStaticMarkup(
      <OffersListPane
        data={{
          ...empty,
          total: 1,
          roleTotal: 1,
          items: [
            {
              id: "o1",
              title: "Big brake kit",
              cover: null,
              askingCents: 145000,
              name: "Sam",
              amountCents: 130000,
              counterCents: null,
              status: "open",
              createdAt: "2026-12-16T10:00:00Z",
              expiresAt: null,
              unread: false,
              needsYou: true,
            },
          ],
        }}
        params={params}
        activeId="o1"
      />,
    );
    expect(html).toContain('href="/offers/o1?role=received&amp;status=open"');
    // Filters keep the open offer open, and keep the side.
    expect(html).toContain('href="/offers/o1?role=received"');
    expect(html).toContain('href="/offers/o1?role=made&amp;status=open"');
    expect(html).toContain('aria-current="page"');
    // No counts on controls.
    expect(html).not.toMatch(/Received \(/);
  });
});

/** What waits on the reader leads every page, so none sits on a later one (6.4e). */
describe("waiting first, across pages of 25", () => {
  it("fills the rest of page one after the waiting offers", () => {
    expect(offersPageRanges(1, 3, 40)).toEqual({ first: [0, 2], rest: [0, 21] });
    expect(offersPageRanges(1, 0, 40)).toEqual({ first: null, rest: [0, 24] });
    expect(offersPageRanges(1, 0, 0)).toEqual({ first: null, rest: null });
  });
  it("reads no waiting range on page two when nothing, or only a few, wait", () => {
    // 0 waiting: page two is the rest from 25 on, and the waiting read asks for nothing.
    expect(offersPageRanges(2, 0, 30)).toEqual({ first: null, rest: [25, 29] });
    // 3 waiting: page one showed them and 22 of the rest; page two carries on from 22.
    expect(offersPageRanges(2, 3, 30)).toEqual({ first: null, rest: [22, 29] });
  });
  it("leaves no room for the rest while waiting offers fill the page", () => {
    // Exactly 25 waiting: page one is all of them, page two starts the rest.
    expect(offersPageRanges(1, 25, 10)).toEqual({ first: [0, 24], rest: null });
    expect(offersPageRanges(2, 25, 10)).toEqual({ first: null, rest: [0, 9] });
  });
  it("carries on from where the rest left off on later pages", () => {
    // 30 waiting: page two shows the last 5 of them, then the rest from the start.
    expect(offersPageRanges(2, 30, 60)).toEqual({ first: [25, 29], rest: [0, 19] });
    // Page three is all rest, picking up after the 20 page two showed.
    expect(offersPageRanges(3, 30, 60)).toEqual({ first: null, rest: [20, 44] });
    // The last page runs short.
    expect(offersPageRanges(4, 30, 60)).toEqual({ first: null, rest: [45, 59] });
  });
  it("reads nothing on a page past the end", () => {
    expect(offersPageRanges(99, 3, 30)).toEqual({ first: null, rest: null });
    expect(offersPageRanges(2, 3, 22)).toEqual({ first: null, rest: null });
  });
});
