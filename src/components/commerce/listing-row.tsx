import Link from "next/link";
import type { ReactNode } from "react";

import {
  ButtonLink,
  Media,
  MEDIA_SIZES,
  RowMeta,
  RowTitle,
} from "@/components/ui";
import { formatPrice } from "@/lib/marketplace/taxonomy";

import {
  listingFacts,
  listingState,
  listingStep,
  type ListingRowData,
} from "./listing-state";
import { StatusChip } from "./order-status";

/** What the read-only row draws: the part, its price and its state. */
export type ListingRowSummary = Pick<
  ListingRowData,
  "id" | "title" | "cover" | "status" | "priceCents"
> &
  Partial<Pick<ListingRowData, "topOffer">>;

/**
 * A seller's own part as a row: the one row for it on Selling and on My
 * listings (Neil's rulings of 26 December 2026), and read-only in the garage.
 *
 * A quiet row. The square photo, the title, the asking price with the
 * part's state in a word (the one set of names, `listingState`), and one
 * grey line of news when there is any: the top offer and who made it, when
 * it ends, questions to answer, why a part is off the market. Then at most
 * one button, the thing to do next (`listingStep`: See the offer, Finish
 * listing, See the order, Read the notice), and the round More the page
 * gives it, which holds everything else (Edit, Pause, its past offers).
 *
 * How it ships and the car it came off are not on the row: a seller knows
 * both, and the part's own page says them.
 *
 * In a narrow row (a phone, a narrow column) the words stack beside the
 * photo and the button sits under them. Where the row itself has 900px or
 * more it is one line of columns: the photo, the title over its news, the
 * state, the price, the button, More. Views and watchers are said there
 * when there is no news.
 *
 * A tap on the photo or the title opens the part; a draft opens its editor.
 * A part DRVN removed opens nothing.
 *
 * `readOnly` draws the photo, the title, the price and the state as one
 * link, with no news and nothing to press: a list that shows a seller's
 * parts without managing them (a car's Parts for sale in the garage).
 *
 * The page reads the part and gives the More its actions; this row only
 * draws them.
 */
export function ListingRow(
  props: { as?: "div" | "li" } & (
    | {
        row: ListingRowData;
        /** The time the news is said against ("ends in 5 hours"). */
        now: number;
        timeZone: string;
        /** The row's round More, with its actions (the page's ListingMore). */
        more?: ReactNode;
        readOnly?: false;
      }
    | {
        row: ListingRowSummary;
        readOnly: true;
        now?: never;
        timeZone?: never;
        more?: never;
      }
  ),
) {
  const { row } = props;
  const state = listingState(row);
  const open =
    row.status === "removed"
      ? undefined
      : row.status === "draft"
        ? `/listings/${row.id}/edit`
        : `/listings/${row.id}`;
  // No photo, or one that fails to load, shows the no-photo mark.
  const photo = (alt: string) => (
    <Media
      src={row.cover ?? undefined}
      alt={alt}
      className="h-full w-full"
      sizes={MEDIA_SIZES.row}
      fallback="part"
    />
  );
  const now = (
    <span className="listingrow__now">
      <span className="listingrow__price">{formatPrice(row.priceCents)}</span>
      <span className="listingrow__state">
        <StatusChip tone={state.tone}>{state.words}</StatusChip>
      </span>
    </span>
  );

  if (props.readOnly) {
    const words = (
      <span className="listingrow__in listingrow__in--link">
        <span className="listingrow__img">{photo("")}</span>
        <span className="listingrow__body">
          <RowTitle as="span" className="listingrow__title">
            {row.title}
          </RowTitle>
          {now}
        </span>
      </span>
    );
    return open ? (
      <Link
        href={open}
        className="listingrow listingrow--link"
        data-testid="listing-row"
        data-key={row.id}
      >
        {words}
      </Link>
    ) : (
      <span
        className="listingrow listingrow--link"
        data-testid="listing-row"
        data-key={row.id}
      >
        {words}
      </span>
    );
  }

  const Tag = props.as ?? "div";
  const facts = listingFacts(props.row, props.now, props.timeZone);
  const step = listingStep(props.row);
  const news = facts.offer || facts.news.length > 0;

  return (
    <Tag className="listingrow" data-testid="listing-row" data-key={row.id}>
      <div className="listingrow__in">
        {open ? (
          <Link href={open} className="listingrow__img">
            {photo(row.title)}
          </Link>
        ) : (
          <span className="listingrow__img">{photo(row.title)}</span>
        )}
        <div className="listingrow__body">
          {open ? (
            <RowTitle href={open} className="listingrow__title">
              {row.title}
            </RowTitle>
          ) : (
            <RowTitle className="listingrow__title">{row.title}</RowTitle>
          )}
          {now}
          {news ? (
            <RowMeta className="listingrow__news">
              {facts.offer && (
                <>
                  Top offer{" "}
                  <b className="font-semibold text-ink">{facts.offer.cents}</b>{" "}
                  from {facts.offer.buyer}
                  {facts.news.length ? " · " : ""}
                </>
              )}
              {facts.news.join(" · ")}
            </RowMeta>
          ) : facts.counts.length > 0 ? (
            <RowMeta className="listingrow__news listingrow__counts">
              {facts.counts.join(" · ")}
            </RowMeta>
          ) : null}
          {step && (
            <span className="listingrow__step">
              <ButtonLink
                href={step.href}
                variant={step.primary ? "live" : "default"}
              >
                {step.label}
              </ButtonLink>
            </span>
          )}
        </div>
        {props.more ? (
          <span className="listingrow__more">{props.more}</span>
        ) : null}
      </div>
    </Tag>
  );
}
