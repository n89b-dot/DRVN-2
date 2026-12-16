import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OffersAttention, OffersListPane, offersQuery, parseOffersParams, restRange, type OffersListData } from "./offers-list";

const empty: OffersListData = {
  role: "received",
  failed: false,
  items: [],
  total: 0,
  roleTotal: 0,
  attention: 0,
  scopedTitle: null,
};

/** A failed read is never an empty page (6.4d). */
describe("the offers list when a read fails", () => {
  it("a list that couldn't be read says so, never 'No offers yet'", () => {
    const html = renderToStaticMarkup(<OffersListPane data={{ ...empty, failed: true }} params={parseOffersParams({})} />);
    expect(html).toContain("Couldn&#x27;t load offers");
    expect(html).not.toContain("No offers yet");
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
    });
    expect(parseOffersParams({ role: "sideways", status: "lost" })).toEqual({ role: null, status: null, listing: null, page: 1 });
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
    expect(restRange(0, 3, 3)).toEqual([0, 21]);
    expect(restRange(0, 0, 0)).toEqual([0, 24]);
  });
  it("leaves no room for the rest while waiting offers fill the page", () => {
    expect(restRange(0, 30, 25)).toBeNull();
  });
  it("carries on from where the rest left off on later pages", () => {
    // 30 waiting: page two shows the last 5 of them, then the rest from the start.
    expect(restRange(25, 30, 5)).toEqual([0, 19]);
    // Page three is all rest, picking up after the 20 page two showed.
    expect(restRange(50, 30, 0)).toEqual([20, 44]);
  });
});
