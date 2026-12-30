"use client";

import Link from "next/link";

import { Media, Popover, Pressable } from "@/components/ui";
import { marketplaceHref, type ListingFilters } from "@/lib/marketplace/state";

import { CarMenu } from "./car-menu";
import { CAR_CARD_PHOTO } from "./front-notes";
import { SaveSearchButton } from "./save-search-button";
import { carWords, shopCar, type GarageChoice, type PickedCar } from "./shop-car";
import { useShop } from "./use-shop";

/** Cars offered as buttons; the rest are in the menu beside them. */
const OFFERED = 3;

/**
 * The front's first card, which is its one place to say which car the parts
 * are for (M-1): the member's cars as buttons, offered and never applied.
 * With a car chosen it says how many parts there are for it, beside that
 * car's own photo.
 */
export function FrontCarCard({ filters, garage, owned, picked, signedIn, resumeSave, total, totalIsCapped }: {
  filters: ListingFilters;
  garage: GarageChoice[];
  /** Every car in the garage, the ones not in the catalogue too. */
  owned: number;
  picked: PickedCar | null;
  signedIn: boolean;
  /** Back from signing in to save this search. */
  resumeSave: boolean;
  /** Parts for the car chosen; null with none chosen. */
  total: number | null;
  totalIsCapped: boolean;
}) {
  const { go, hrefFor } = useShop(filters, { onFront: true });
  const car = shopCar(filters, garage, picked);
  const saved = Object.fromEntries(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const menu = (words: string, className: string) => (
    <Popover
      label="Shopping for"
      width="l"
      opener={(opener) => <Pressable className={className} {...opener}>{words}</Pressable>}
    >
      {({ close, sheet }) => (
        <CarMenu shown={filters} garage={garage} owned={owned} picked={picked} signedIn={signedIn} phone={sheet} onChoose={(to) => { close(); go(to); }} />
      )}
    </Popover>
  );
  const none = total === 0;
  const single = total === 1 && !totalIsCapped;
  return (
    <article className="promo promo--lead">
      <div className="promo__head">
        <p className="promo__label">{car ? "Shopping for" : "Your car"}</p>
        <h2 className="promo__h">
          {!car ? "See the parts for your car" : none ? `Nothing for ${car.whose} yet` : `${(total ?? 0).toLocaleString("en-US")}${totalIsCapped ? "+" : ""} ${single ? "part" : "parts"} for ${car.whose}`}
        </h2>
        {car ? none && <p className="promo__p">Parts arrive as owners release them from their builds.</p>
          : garage.length === 0 && <p className="promo__p">Tell us what you drive and the page narrows to parts for it.</p>}
      </div>
      <div className="promo__act">
        {car ? (
          <>
            {none ? <SaveSearchButton key={marketplaceHref(filters)} params={saved} signedIn={signedIn} resume={resumeSave} onCarCard /> : <Link href={hrefFor({ sort: "newest" })} className="promo__btn">{single ? "See it" : "See them"}</Link>}
            {menu("Change car", "promo__link")}
          </>
        ) : garage.length === 0 ? menu("Choose your car", "promo__btn") : (
          <>
            {garage.slice(0, OFFERED).map((mine) => {
              const { small, big } = carWords(mine);
              const to = { vehicle: mine.vehicle, vyear: mine.vyear || undefined };
              return (
                <Link key={mine.id} href={hrefFor(to)} scroll={false} prefetch={false} className="promo__btn promo__btn--car">
                  <small>{small} </small>
                  <span>{big}</span>
                </Link>
              );
            })}
            {menu("Select another car", "promo__link")}
          </>
        )}
      </div>
      <Media
        src={car?.mine?.photo ?? CAR_CARD_PHOTO}
        alt=""
        className="promo__pic"
        sizes="(max-width: 900px) 45vw, (max-width: 1180px) 40vw, 260px"
        focal={car?.mine?.photo ? car.mine.focal : null}
        eager
      />
    </article>
  );
}
