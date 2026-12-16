import Link from "next/link";
import type { ReactNode } from "react";

import { ButtonLink, type ListingCardData } from "@/components/ui";
import { Icon } from "@/components/ui/icons";
import { IntentLink } from "@/components/ui/intent-link";
import { Media } from "@/components/ui/primitives";
import { ListingCartButton } from "@/features/commerce/quick-commerce";
import { LikeButton, SaveButton } from "@/features/social/buttons";
import { cx } from "@/lib/format";
import { deliveryLabel } from "@/lib/marketplace/delivery";
import { fitLine } from "@/lib/marketplace/fitment";
import { listingHref } from "@/lib/marketplace/state";
import { conditionLabel, formatPrice } from "@/lib/marketplace/taxonomy";

export type PartCardForm = "marketplace" | "home";

/** The words for a part that is not for sale any more, said beside its price. */
function stateWord(flag: string | null | undefined): string | null {
  if (!flag) return null;
  return flag.charAt(0).toUpperCase() + flag.slice(1);
}

/**
 * The part card (PRD M-14): one card wherever a part is for sale, in two forms.
 *
 * Marketplace: the photo; the car it came off, as a link; the title; the price
 * with Save and Add to cart; condition and shipping or pickup; the fit line
 * when there is one; the seller's photo and name with Like.
 * Home: the photo; the price with Like and Save; the title; why it is there
 * (the fit line, or "You follow {name}").
 *
 * Nothing is drawn over the photo. It is 4:3, or square when the part says
 * its photo is (`cover_shape`, PRD 5.1). The fit line takes its words from
 * `fitLine` (FT-1) and says nothing without evidence (FT-2, FT-4). Every
 * action is named for its part, so one card's buttons are told from the
 * next card's.
 */
export function PartCard({
  part,
  form = "marketplace",
  isLoggedIn = false,
  viewerId = null,
  path = "/marketplace",
  eager = false,
  prefetch = false,
  ownAction,
  inert = false,
}: {
  part: ListingCardData;
  form?: PartCardForm;
  isLoggedIn?: boolean;
  /** Your own part has no Save, cart or Like: it offers Edit instead. */
  viewerId?: string | null;
  /** The page the card is on: what a save or like revalidates, and where
   *  the part page's back link returns to. */
  path?: string;
  /** The first photo on a page loads first. */
  eager?: boolean;
  prefetch?: boolean;
  /** In place of Edit on your own part (a shop's own control); null for none. */
  ownAction?: ReactNode;
  /** Drawn as a picture only (the sign-in page's backdrop): no actions. */
  inert?: boolean;
}) {
  const href = listingHref(part.id, path);
  const own = Boolean(viewerId && part.seller_id === viewerId);
  const gone = stateWord(part.status_flag);
  const fit = fitLine(part.fit);
  const why = fit ? null : form === "home" ? part.shown_because ?? null : null;
  const condition = conditionLabel(part.condition);
  const delivery =
    part.shipping_mode || typeof part.shipping_cents === "number" ? deliveryLabel(part) : null;
  const square = part.cover_shape === "square";

  const save = !own && !inert && (
    <SaveButton variant="icon" targetType="listing" targetId={part.id} itemLabel={part.title} path={path} initialSaved={Boolean(part.viewer_saved)} isLoggedIn={isLoggedIn} />
  );
  const like = !own && !inert && (
    <LikeButton targetId={part.id} path={path} initialLiked={Boolean(part.viewer_liked)} isLoggedIn={isLoggedIn} itemLabel={part.title} />
  );
  const cart = !own && !inert && !gone && <ListingCartButton listingId={part.id} title={part.title} />;
  const edit =
    own && !inert
      ? ownAction !== undefined ? ownAction : (
          <ButtonLink href={`/listings/${part.id}/edit`} variant="ghost" aria-label={`Edit ${part.title}`}>
            Edit
          </ButtonLink>
        )
      : null;

  return (
    <article className={cx("partcard", `partcard--${form}`, gone && "is-gone")} data-part={part.id}>
      {/* The photo opens the part too, for a pointer; the title is the one
          link a keyboard or screen reader meets. */}
      <IntentLink href={href} prefetch={prefetch} tabIndex={-1} aria-hidden="true" className={cx("partcard__photo", square && "partcard__photo--square")}>
        {part.cover_url ? (
          <Media src={part.cover_url} alt="" eager={eager} role="card" className="h-full w-full" />
        ) : (
          <span className="partcard__nophoto">
            <Icon name="image" className="partcard__nophoto-ico" />
          </span>
        )}
      </IntentLink>
      <div className="partcard__body">
        {form === "marketplace" && part.source_car_name ? (
          <p className="partcard__car">
            <span className="partcard__off">Off a </span>
            {part.source_car_slug ? (
              <Link href={`/cars/${part.source_car_slug}`} prefetch={false}>
                {part.source_car_name}
              </Link>
            ) : (
              <span className="partcard__carname">{part.source_car_name}</span>
            )}
          </p>
        ) : null}
        {form === "home" ? <PriceLine price={part.price_cents} actions={<>{like}{save}{edit}</>} /> : null}
        <h3 className="partcard__title">
          <IntentLink href={href} prefetch={prefetch}>
            {part.title}
          </IntentLink>
        </h3>
        {form === "marketplace" ? (
          <>
            <PriceLine price={part.price_cents} actions={<>{save}{cart}{edit}</>} />
            {[gone ?? condition, delivery].some(Boolean) ? (
              <p className="partcard__meta">{[gone ?? condition, delivery].filter(Boolean).join(" · ")}</p>
            ) : null}
          </>
        ) : null}
        {fit ? (
          <p className={cx("partcard__fit", fit.stated && "is-stated")}>
            {fit.stated ? <Icon name="check" className="partcard__tick" /> : null}
            {fit.text}
          </p>
        ) : why ? (
          <p className="partcard__fit">{why}</p>
        ) : null}
        {form === "marketplace" && (part.seller || like) ? (
          <div className="partcard__foot">
            {part.seller ? <Seller seller={part.seller} /> : <span />}
            {like}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function PriceLine({ price, actions }: { price: number; actions: ReactNode }) {
  return (
    <div className="partcard__priceline">
      <p className="partcard__price">{formatPrice(price)}</p>
      <div className="partcard__acts">{actions}</div>
    </div>
  );
}

function Seller({ seller }: { seller: NonNullable<ListingCardData["seller"]> }) {
  const face = seller.avatar_url ? (
    <Media src={seller.avatar_url} alt="" role="avatar" className="partcard__face" />
  ) : (
    <span className="partcard__face partcard__face--none" aria-hidden="true">
      {(seller.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
  return seller.username ? (
    <Link href={`/u/${seller.username}`} prefetch={false} className="partcard__seller">
      {face}
      <span className="partcard__sellername">{seller.name}</span>
    </Link>
  ) : (
    <span className="partcard__seller">
      {face}
      <span className="partcard__sellername">{seller.name}</span>
    </span>
  );
}

/**
 * Part cards in rows (PRD M-15): two across on a phone; on a wider screen as
 * many as fit, each keeping its width, so one card alone stays a card.
 */
export function PartGrid({ label, children }: { label: string; children: ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  return (
    <div className="partgrid">
      <ul className="partgrid__list" aria-label={label}>
        {items.filter(Boolean).map((child, i) => (
          <li key={(child as { key?: string | null })?.key ?? i} className="partgrid__item">
            {child}
          </li>
        ))}
      </ul>
    </div>
  );
}
