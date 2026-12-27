import Link from "next/link";
import type { ReactNode } from "react";

import { ButtonLink, type ListingCardData } from "@/components/ui";
import { IntentLink } from "@/components/ui/intent-link";
import { NarrowingGrid } from "@/components/ui/narrowing-grid";
import { SharedPhoto } from "@/components/ui/shared-photo";
import { partPhotoName } from "@/components/ui/shared-photo-name";
import { Avatar, Media } from "@/components/ui/primitives";
import { ListingCartButton } from "@/features/commerce/quick-commerce";
import { LikeButton, SaveButton } from "@/features/social/buttons";

import { FitLine } from "./fit-line";
import { cx } from "@/lib/format";
import { cardDeliveryLabel } from "@/lib/marketplace/delivery";
import { fitLine } from "@/lib/marketplace/fitment";
import { listingHref } from "@/lib/marketplace/state";
import { conditionLabel, formatPrice } from "@/lib/marketplace/taxonomy";

export type PartCardForm = "marketplace" | "home";

/** The word for a part that is not for sale any more, said beside its price
 *  in place of its condition. */
/** What a part that has gone says in its price row (round 9, 3). */
function stateWord(flag: string | null | undefined): string | null {
  if (!flag) return null;
  if (flag === "sold") return "Sold";
  if (flag === "reserved") return "On hold";
  return "Not for sale";
}

/**
 * The part card (PRD M-14): one card wherever a part is for sale, in two forms.
 *
 * Marketplace: the photo, with Save and Add to cart on its corner; the car it
 * came off, as a link; the title; the price with the condition beside it;
 * shipping or pickup; the fit line when there is one; the seller's photo and
 * name with Like.
 * Home: the photo, with Save on its corner; the price with Like; the title;
 * why it is there (the fit line, or "You follow {name}").
 * A part that has gone (sold, held for a buyer, or taken off sale) stays where
 * it is and says so in its price row, with no Like, Save or cart — only the
 * removal of a save the member already has (review finding 21). So does a
 * part whose state couldn't be checked (`unchecked`), with no price either,
 * until it is: what it costs, or whether it is for sale, isn't known.
 *
 * The photo is 4:3, or square when the part says its photo is (`cover_shape`,
 * 5.1). On it are only the round controls, on solid plates, never words about
 * the part: a car's photo carries nothing (DESIGN.md), and a part's carries
 * only these. The fit line takes its words from `fitLine` (FT-1) and says
 * nothing without evidence (FT-2, FT-4). Every action is named for its part,
 * so one card's buttons are told from the next card's.
 */
export function PartCard({
  part,
  form = "marketplace",
  isLoggedIn = false,
  viewerId = null,
  path = "/marketplace",
  eager = false,
  prefetch = false,
  inert = false,
  share = false,
  unchecked = false,
  holdLine = false,
  carNamed = false,
  onMark,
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
  /** Drawn as a picture only (the sign-in page's backdrop): no actions. */
  inert?: boolean;
  /** Its photo grows into the part page's photo, and back (SharedPhoto).
   *  Only where the part is on the page once: Home and the Marketplace. */
  share?: boolean;
  /** Its state couldn't be checked (round 9, 13): no price, Like, Save or
   *  cart until it is. */
  unchecked?: boolean;
  /** Its line is being read again (Home, after a Back): its room is kept,
   *  nothing in it seen or read out, until the fresh card comes. */
  holdLine?: boolean;
  /** The page names the one car every part on it is shown for (Home
   *  narrowed to a car): a stated fit says "Fits · Off a …", not the car. */
  carNamed?: boolean;
  /** Told when the member saves or likes the part here, or takes it back. */
  onMark?: (id: string, mark: "saved" | "liked", value: boolean) => void;
}) {
  const href = listingHref(part.id, path);
  const own = Boolean(viewerId && part.seller_id === viewerId);
  const gone = unchecked ? "Couldn't check" : stateWord(part.status_flag);
  const price = unchecked ? null : formatPrice(part.price_cents);
  // Your own part says nothing about fit: your garage matching the part you
  // are selling tells you nothing (the part page holds the same rule).
  // What the line says: about fit, else (on Home) why it is shown or what it
  // came off. Your own part says nothing about fit.
  const said = own ? null : fitLine(part.fit, { carNamed });
  const offCar = form === "home" && part.source_car_name ? `Off a ${part.source_car_name}` : null;
  const saidWhy = said ? null : form === "home" ? (part.shown_because ?? offCar) : null;
  // A part not checked, or not yet read again, says none of it: what it said
  // may no longer be true (night review, finding 7). Being read again, the
  // line keeps its room, unseen, so the wall below it does not move.
  const quiet = unchecked || holdLine;
  const fit = quiet ? null : said;
  const why = quiet ? null : saidWhy;
  const beside = gone ?? conditionLabel(part.condition);
  // A part that has sold or is held for a buyer has no shipping to offer.
  const delivery = gone ? null : cardDeliveryLabel(part);
  const square = part.cover_shape === "square";
  // A part that has gone stays in place, says so, and can't be liked or
  // saved: there is nothing left to want (round 9, 3).
  const acts = !own && !inert && !gone;
  // Review finding 21: but a save the member already has can still be
  // removed — clearing Saved doesn't depend on the part being for sale.
  // Never for a part whose state couldn't be checked, or signed out.
  const removeOnly = !own && !inert && !unchecked && isLoggedIn && Boolean(gone) && Boolean(part.viewer_saved);
  // On Saved that bookmark stays once it is emptied, as every other row's
  // does there, so a slip of the thumb can be taken back with a second tap
  // (Neil, 26 December 2026). Anywhere else it only removes, and then goes.
  // Sold and on hold only: the database takes a save of those, and refuses
  // one of a part taken off sale (social_target_must_exist), which would
  // leave a bookmark that answers "That's no longer on DRVN."
  const takeBack = removeOnly && path === "/saved" && (part.status_flag === "sold" || part.status_flag === "reserved");

  // Signed out, Save and Like ask to sign in and come back to the part's own
  // page, which finishes the save or the like (`?action=`). The wall cannot:
  // nothing there knows which part it was. On Saved, a change leaves Saved as
  // drawn: the card stays with its bookmark off, and a second tap saves it again.
  const save = (acts || removeOnly) && (
    <SaveButton
      variant="icon"
      targetType="listing"
      targetId={part.id}
      itemLabel={part.title}
      path={path === "/saved" ? "/saved" : href}
      initialSaved={Boolean(part.viewer_saved)}
      isLoggedIn={isLoggedIn}
      removeOnly={removeOnly && !takeBack}
      onSaved={onMark && ((value) => onMark(part.id, "saved", value))}
    />
  );
  const like = acts && (
    <LikeButton targetId={part.id} path={path === "/saved" ? "/saved" : href} initialLiked={Boolean(part.viewer_liked)} isLoggedIn={isLoggedIn} itemLabel={part.title} onLiked={onMark && ((value) => onMark(part.id, "liked", value))} />
  );
  const cart = acts && form === "marketplace" && !gone && <ListingCartButton listingId={part.id} title={part.title} />;
  const edit = own && !inert && (
    <ButtonLink href={`/listings/${part.id}/edit`} variant="ghost" className="partcard__edit" aria-label={`Edit ${part.title}`}>
      Edit
    </ButtonLink>
  );
  const onPhoto = save || cart || edit;
  // The photo opens the part too, for a pointer; the title is the one link a
  // keyboard or screen reader meets. No photo, or one that fails to load,
  // shows the no-photo mark.
  const photo = (
    <IntentLink href={href} prefetch={prefetch} tabIndex={-1} aria-hidden="true" className="partcard__photo" data-testid="partcard-photo">
      <Media src={part.cover_url ?? undefined} alt="" eager={eager} role="card" className="h-full w-full" fallback="part" />
    </IntentLink>
  );

  return (
    <article className={cx("partcard", `partcard--${form}`, gone && "is-gone")} data-part={part.id}>
      <div className={cx("partcard__media", square && "partcard__media--square")}>
        {share ? <SharedPhoto name={partPhotoName(part.id)}>{photo}</SharedPhoto> : photo}
        {onPhoto ? (
          <div className="partcard__onphoto">
            {save}
            {cart}
            {edit}
          </div>
        ) : null}
      </div>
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
        {form === "home" ? (
          <div className="partcard__priceline">
            {price ? <p className="partcard__price">{price}</p> : null}
            {gone ? <span className="partcard__beside">{gone}</span> : like}
          </div>
        ) : null}
        <h3 className="partcard__title">
          <IntentLink href={href} prefetch={prefetch}>
            {part.title}
          </IntentLink>
        </h3>
        {form === "marketplace" ? (
          <>
            <p className="partcard__priceline">
              {price ? <span className="partcard__price">{price}</span> : null}
              {beside ? <span className="partcard__beside">{beside}</span> : null}
            </p>
            {delivery ? <p className="partcard__meta">{delivery}</p> : null}
          </>
        ) : null}
        {holdLine ? (
          <FitLine fit={said ?? (saidWhy ? { text: saidWhy } : null)} more={carNamed && said ? offCar : null} held />
        ) : (
          <FitLine fit={fit ?? (why ? { text: why } : null)} more={carNamed && fit ? offCar : null} />
        )}
        {form === "marketplace" && (part.seller || like) ? (
          <div className="partcard__foot">
            {/* With no seller (a member's own profile), the heart leads the
                line and its drawn edge sits on the text's edge above. */}
            {part.seller ? <Seller seller={part.seller} /> : null}
            {like}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function Seller({ seller }: { seller: NonNullable<ListingCardData["seller"]> }) {
  // The seller is a person, so round: the shared Avatar, at its smallest.
  const face = (
    <Avatar size="xs" src={seller.avatar_url} name={seller.name} className="partcard__face" />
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
 * `dense` lets a card go down to 192px (224 otherwise) from 1024px, for a
 * grid with a column beside it: the Marketplace's results are four across
 * at 1440.
 */
export function PartGrid({
  label,
  children,
  twoRows = false,
  dense = false,
  narrows,
}: {
  label: string;
  children: ReactNode;
  /** The list a page's search and filters narrow (the Marketplace): it dims
   *  while the new one loads, and parts that stay glide (NarrowingGrid).
   *  `within` is the path those searches and filters go to. */
  narrows?: { keep: string; within: string };
  /** Two full rows at every width, however many columns it has (four parts
   *  on a phone, up to ten wide): a page with more to say under the parts
   *  (the front door), whose "All parts" link has the rest. Give it at
   *  least ten; with fewer, the last row runs short. */
  twoRows?: boolean;
  /** From 1024px cards may be as narrow as 192px, so one more fits across
   *  where the grid shares the page with a column (the Marketplace's
   *  filters). Not with `twoRows`, whose counts follow the 224px card. */
  dense?: boolean;
}) {
  const items = Array.isArray(children) ? children : [children];
  if (narrows) {
    return (
      <div className={cx("partgrid", dense && "partgrid--dense")}>
        <NarrowingGrid
          {...narrows}
          className="partgrid__list"
          label={label}
          items={items.filter(Boolean).map((child, i) => ({ key: String((child as { key?: string | null })?.key ?? i), content: child }))}
        />
      </div>
    );
  }
  return (
    <div className={cx("partgrid", twoRows && "partgrid--rows2", dense && !twoRows && "partgrid--dense")}>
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
