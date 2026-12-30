import Link from "next/link";

import { CategoryTiles } from "@/components/commerce";
import { Icon, Media, SlidingRow, Statement, TextLink } from "@/components/ui";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import type { Front } from "@/lib/marketplace/front";
import { categoryHref, listHref, marketplaceHref, refinementCount, type ListingFilters } from "@/lib/marketplace/state";
import { FRONT_TYPES_LEAST } from "@/lib/marketplace/ways";

import { FrontCarCard } from "./front-car-card";
import { FRONT_NOTES } from "./front-notes";
import { JustListed } from "./just-listed";
import { MarketplaceRetrievalError } from "./retrieval-error";
import type { GarageChoice, PickedCar } from "./shop-car";
import { MarketplaceViewEvent } from "./view-events";

/**
 * The Marketplace with nothing chosen: a shop front (M-1). The car's card and
 * two notes, the six categories, part types by photo, three more ways in, and
 * the newest parts last. With a car chosen the same page is about that car.
 * Sections with nothing to show are left out, never drawn empty.
 */
export function MarketplaceFront({ front, filters, garage, owned, picked, viewerId, resumeSave = false }: {
  front: Front;
  /** The address: nothing, or the car. */
  filters: ListingFilters;
  garage: GarageChoice[];
  /** Every car in the garage, the ones not in the catalogue too. */
  owned: number;
  picked: PickedCar | null;
  viewerId: string | null;
  /** Back from signing in to save this search. */
  resumeSave?: boolean;
}) {
  const signedIn = Boolean(viewerId);
  if (front.status === "error") return <MarketplaceRetrievalError reference={front.errorReference} />;
  return (
    <div className="front">
      <MarketplaceViewEvent viewKey={marketplaceHref(filters)} entry={{ kind: "results", count: front.total ?? front.shelves[0]?.parts.length ?? 0, hasQuery: false, filters: refinementCount(filters), category: false }} />
      <section aria-label="From DRVN">
        <SlidingRow className="promos" ruler={false}>
          <li>
            <FrontCarCard filters={filters} garage={garage} owned={owned} picked={picked} signedIn={signedIn} resumeSave={resumeSave} total={front.total} totalIsCapped={front.totalIsCapped} />
          </li>
          {FRONT_NOTES.map((note) => (
            <li key={note.label}>
              <article className="promo">
                <Media src={note.photo} alt="" className="promo__pic" sizes="(max-width: 900px) 216px, (max-width: 1180px) 45vw, 300px" />
                <div className="promo__txt">
                  <p className="promo__label">{note.label}</p>
                  <h2 className="promo__h">{note.title}</h2>
                  <div className="promo__act">
                    <TextLink press href={note.link.href}>{note.link.words}</TextLink>
                  </div>
                </div>
              </article>
            </li>
          ))}
        </SlidingRow>
      </section>

      <section>
        <Statement as="h2" size="xs" className="front__h">Shop by category</Statement>
        <CategoryTiles size="block" label="Categories" hrefFor={(slug) => categoryHref(filters, slug)} />
      </section>

      {front.types.length >= FRONT_TYPES_LEAST && (
        <section>
          <Statement as="h2" size="xs" className="front__h">Shop by part type</Statement>
          <SlidingRow className="typetiles" label="Part types">
            {front.types.map((type) => (
              <li key={type.slug}>
                <Link prefetch={false} href={categoryHref(filters, type.category, type.slug)} className="typetile">
                  <Media src={type.photo ?? undefined} alt="" className="typetile__pic" sizes="(max-width: 900px) 40vw, 200px" fallback="part" />
                  <span className="typetile__name">{type.label}</span>
                </Link>
              </li>
            ))}
          </SlidingRow>
        </section>
      )}

      {front.ways.length > 0 && (
        <section>
          <Statement as="h2" size="xs" className="front__h">More ways to shop</Statement>
          <ul className="waycards">
            {front.ways.map(({ way, photo, fromCents }) => (
              <li key={way.key}>
                <Link prefetch={false} href={listHref(filters, way.filter)} className="waycard">
                  <span className="waycard__icon" aria-hidden="true"><Icon name={way.icon} className="" /></span>
                  <span className="waycard__words">
                    <span className="waycard__name">{way.name}</span>
                    <span className="waycard__line">{way.line}</span>
                  </span>
                  <Media src={photo ?? undefined} alt="" className="waycard__pic" sizes="(max-width: 900px) 72px, 160px" fallback="part" />
                  <span className="waycard__foot">
                    {fromCents !== null && <span>From <b>{formatPrice(fromCents)}</b></span>}
                    <Icon name="arrow-right" className="ml-auto h-5 w-5" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <JustListed shelves={front.shelves} filters={filters} isLoggedIn={signedIn} viewerId={viewerId} />
    </div>
  );
}
