import Link from "next/link";
import type { ReactNode } from "react";

import { ButtonLink, ObjectRow, TextLink } from "@/components/ui";
import { formatPrice } from "@/lib/marketplace/taxonomy";

import { listingFacts, listingOffersLink, listingState, type ListingRowData } from "./listing-state";
import { StatusChip } from "./order-status";

/** What the read-only row draws: the part, its price and its state. */
export type ListingRowSummary = Pick<ListingRowData, "id" | "title" | "cover" | "status" | "priceCents"> &
  Partial<Pick<ListingRowData, "topOffer" | "delivery" | "sourceCar">>;

/** The states a part is, or can be put back, for sale in: how it ships is said. */
const SHIPS_SAID = new Set(["active", "draft", "paused", "reserved"]);
/** The states with a round More. Reserved, sold and removed parts have none:
 *  their order, or moderation, decides them. */
const HAS_MORE = new Set(["active", "paused", "archived", "draft"]);

/**
 * A seller's own part as a row: the one row for it on Selling and on My
 * listings (Neil's ruling of 26 December 2026), and read-only in the garage.
 *
 * The photo, the title with the asking price, its state in a word (the one
 * set of names, `listingState`), one line of facts (the top offer and who
 * made it, when it ends, views, watchers, questions), how it ships and the
 * car it came off. Under them the row's buttons, the same for a state on
 * every page: See the offer, Edit, See the order, Read the notice, and the
 * round More the page gives it.
 *
 * A tap on the photo or the title opens the part; a draft opens its editor.
 * A part DRVN removed opens nothing.
 *
 * `readOnly` draws the part, its price and its state as one link, with no
 * facts and no actions: a list that shows a seller's parts without managing
 * them (a car's Parts for sale in the garage).
 *
 * The page reads the part and gives the More its actions; this row only
 * draws them.
 */
export function ListingRow(
  props: { as?: "div" | "li" } & (
    | {
        row: ListingRowData;
        /** The time the facts are said against ("ends in 5 hours"). */
        now: number;
        timeZone: string;
        /** The row's round More, with its actions (the page's ListingMore).
         *  Drawn only in the states that have one. */
        more?: ReactNode;
        readOnly?: false;
      }
    | { row: ListingRowSummary; readOnly: true; now?: never; timeZone?: never; more?: never }
  ),
) {
  const { row } = props;
  const state = listingState(row);
  const removed = row.status === "removed";
  const open = removed ? undefined : row.status === "draft" ? `/listings/${row.id}/edit` : `/listings/${row.id}`;
  const facts = props.readOnly ? null : listingFacts(props.row, props.now, props.timeZone);
  const offers = props.readOnly ? null : listingOffersLink(props.row);
  const sale = props.readOnly ? null : props.row.sale;
  const editable = row.status === "active" || row.status === "draft" || row.status === "paused";

  const title = (
    <span className="listingrow__head">
      {open && !props.readOnly ? (
        <Link href={open} className="listingrow__title">
          {row.title}
        </Link>
      ) : (
        <span className="listingrow__title">{row.title}</span>
      )}
      <span className="listingrow__price">{formatPrice(row.priceCents)}</span>
    </span>
  );

  const meta = (
    <span className="listingrow__lines">
      <span>
        <StatusChip tone={state.tone}>{state.words}</StatusChip>
      </span>
      {facts && (facts.offer || facts.facts.length > 0) && (
        <span>
          {facts.offer && (
            <>
              Top offer <b className="font-semibold text-ink">{facts.offer.cents}</b> from {facts.offer.buyer}
              {facts.facts.length ? " · " : ""}
            </>
          )}
          {facts.facts.join(" · ")}
        </span>
      )}
      {row.delivery && SHIPS_SAID.has(row.status) && <span>{row.delivery}</span>}
      {row.sourceCar && (
        <span>
          From your{" "}
          {/* One link to a row: where the row itself is the link, the car is words. */}
          {props.readOnly ? (
            row.sourceCar.title
          ) : (
            <TextLink tone="inline" href={`/cars/${row.sourceCar.slug}`}>
              {row.sourceCar.title}
            </TextLink>
          )}
        </span>
      )}
    </span>
  );

  if (props.readOnly) {
    return <ObjectRow href={open} className="listingrow" itemKey={row.id} media={{ src: row.cover ?? undefined, alt: "" }} title={title} meta={meta} />;
  }

  const buttons = [
    offers ? (
      <ButtonLink key="offer" href={offers.href}>
        {offers.label}
      </ButtonLink>
    ) : null,
    editable ? (
      <ButtonLink key="edit" href={`/listings/${row.id}/edit`}>
        Edit
      </ButtonLink>
    ) : null,
    row.status === "sold" && sale && sale !== "unread" ? (
      <ButtonLink key="order" href={`/orders/${sale.orderId}`}>
        See the order
      </ButtonLink>
    ) : null,
    removed ? (
      <ButtonLink key="notice" href="/notifications">
        Read the notice
      </ButtonLink>
    ) : null,
  ].filter(Boolean);
  const more = HAS_MORE.has(row.status) ? props.more : undefined;

  return (
    <ObjectRow
      as={props.as ?? "div"}
      className="listingrow"
      itemKey={row.id}
      media={{ src: row.cover ?? undefined, alt: row.title }}
      mediaHref={open}
      title={title}
      meta={meta}
      below={buttons.length > 0 ? <span className="listingrow__actions">{buttons}</span> : undefined}
      more={more ?? undefined}
    />
  );
}
