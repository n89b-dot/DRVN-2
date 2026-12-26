import { ListingRow, type ListingRowData } from "@/components/commerce";
import { Block, Icon, Menu, RowList } from "@/components/ui";

import { LISTINGS, PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/ListingRow", component: ListingRow } satisfies ExampleMeta;

/** The moment the facts are said against, so "ends in 21 hours" never moves. */
const NOW = Date.parse("2026-12-16T12:00:00Z");
const ENDS = "2026-12-17T09:30:00Z";

/** Eighty characters, as long as a title gets. */
const LONG_TITLE = "Eventuri carbon fibre intake with the heat shield and both cone filters, Mk7.5 R";
/** A long car, named in full. */
const LONG_CAR = { slug: "genesis-coupe", title: "2013 Hyundai Genesis Coupe 3.8 R-Spec" };

const part = (over: Partial<ListingRowData>): ListingRowData => ({
  id: LISTINGS.exhaust.id,
  title: LISTINGS.exhaust.title,
  cover: PHOTO.exhaust,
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
  sourceCar: { slug: "golf-r", title: "2019 Volkswagen Golf R" },
  delivery: "+ $85 shipping · Pickup available",
  ...over,
});

/** A part in each state a seller's list can show, in the order My listings filters them. */
const STATES: { key: string; over: Partial<ListingRowData> }[] = [
  { key: "live", over: {} },
  { key: "offer", over: { topOffer: { cents: 165000, buyer: "Lena Park" }, expiresAt: ENDS, hasOffers: true, unansweredQuestions: 1 } },
  { key: "draft", over: { status: "draft", views: 0, watchers: 0, delivery: "Delivery details not provided" } },
  { key: "paused", over: { status: "paused" } },
  { key: "reserved", over: { status: "reserved", hasOffers: true } },
  { key: "sold", over: { status: "sold", hasOffers: true, sale: { orderId: "order-1", at: "2026-12-03T15:00:00Z", cents: 165000 } } },
  { key: "sold-off", over: { status: "sold" } },
  { key: "withdrawn", over: { status: "archived", hasOffers: true } },
  { key: "removed", over: { status: "removed" } },
];

/** A stand-in for the page's More: the same round button, its rows going nowhere. */
function More({ title }: { title: string }) {
  return (
    <Menu
      label={`More for ${title}`}
      opener={<Icon name="more" className="h-5 w-5" />}
      round
      form="actions"
      className="ml-auto"
      items={[
        { key: "pause", label: "Pause", hint: "Hide it from the market, keep everything", href: "#pause" },
        { key: "withdraw", label: "Withdraw", hint: "Ends its offers and tells the buyers", href: "#withdraw" },
      ]}
    />
  );
}

const row = (key: string, data: ListingRowData) => (
  <ListingRow key={key} as="li" row={{ ...data, id: `${data.id}-${key}` }} now={NOW} timeZone="UTC" more={<More title={data.title} />} />
);

export const EveryState: Example = {
  name: "Every state, as My listings draws it: ruled rows in a block",
  render: () => (
    <Block>
      <RowList as="ul">{STATES.map(({ key, over }) => row(key, part(over)))}</RowList>
    </Block>
  ),
};

export const LongText: Example = {
  name: "Every state with long text: an 80-character title, a long car name, a price in the thousands, no photo on every other row",
  render: () => (
    <Block>
      <RowList as="ul">
        {STATES.map(({ key, over }, index) =>
          row(
            `long-${key}`,
            part({
              title: LONG_TITLE,
              priceCents: 1250000,
              sourceCar: LONG_CAR,
              cover: index % 2 ? null : PHOTO.wheels,
              delivery: "Shipping calculated at checkout · Pickup available",
              ...over,
              ...(over.topOffer ? { topOffer: { cents: 1180000, buyer: "Maximiliano Fernández-Castellanos" } } : {}),
            }),
          ),
        )}
      </RowList>
    </Block>
  ),
};

export const OnSelling: Example = {
  name: "As Selling draws it: each part a white row of its own, the same words and actions",
  render: () => (
    <ul className="grid gap-2">
      {row("selling-live", part({}))}
      {row("selling-offer", part({ title: LONG_TITLE, priceCents: 1250000, sourceCar: LONG_CAR, topOffer: { cents: 1180000, buyer: "Lena Park" }, expiresAt: ENDS, hasOffers: true }))}
      {row("selling-draft", part({ status: "draft", cover: null, views: 0, watchers: 0, sourceCar: null, delivery: "Pickup only" }))}
      {row("selling-paused", part({ status: "paused", title: LISTINGS.seats.title, cover: LISTINGS.seats.cover_url, priceCents: 95000 }))}
      {row("selling-reserved", part({ status: "reserved", title: LISTINGS.wheels.title, cover: PHOTO.wheels, priceCents: 260000, hasOffers: true }))}
    </ul>
  ),
};

export const ReadOnly: Example = {
  name: "Read-only, in a narrow column (a car's Parts for sale in the garage): one link, no facts, no actions",
  render: () => (
    <div className="grid max-w-[360px]">
      <RowList>
        <ListingRow readOnly row={{ id: LISTINGS.exhaust.id, title: LISTINGS.exhaust.title, cover: PHOTO.exhaust, status: "active", priceCents: 189500 }} />
        <ListingRow readOnly row={{ id: LISTINGS.wheels.id, title: LISTINGS.wheels.title, cover: PHOTO.wheels, status: "reserved", priceCents: 260000 }} />
        <ListingRow readOnly row={{ id: LISTINGS.intake.id, title: LONG_TITLE, cover: null, status: "active", priceCents: 1250000 }} />
      </RowList>
    </div>
  ),
};
