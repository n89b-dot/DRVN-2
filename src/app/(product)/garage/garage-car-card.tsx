import Link from "next/link";

import { ButtonLink, FactLine, Media, TextLink } from "@/components/ui";
import { partsForItLine } from "@/lib/cars/part-count";
import { carTitle } from "@/lib/vehicles/label";

import type { GarageSheet } from "./garage-data";

/**
 * One of the member's cars on the Garage (G-7): its photo with nothing on
 * it, its name, its facts, how many parts are listed for it with the way to
 * them (G-6), then List a part and Manage. No large figure: the count is for
 * the member's own car, in words.
 *
 * Not a VehicleCard: that is one whole-row link, and this card holds three.
 */
export function GarageCarCard({
  sheet,
  count,
  eager = false,
}: {
  sheet: GarageSheet;
  /** Parts listed for the car, from `countPartsForCars`; missing when it
   *  wasn't counted (the read failed, or the car isn't in the catalogue). */
  count?: number | null;
  /** The first card's photo loads first. */
  eager?: boolean;
}) {
  const title = carTitle(sheet);
  const manage = `/garage?car=${sheet.id}`;
  const listed = sheet.catalogued ? partsForItLine(count) : null;
  return (
    <article className="gcard" aria-labelledby={`gcard-${sheet.id}`}>
      {/* The name is the card's link; the photo repeats it for a pointer. */}
      <Link href={manage} className="gcard__photo" tabIndex={-1} aria-hidden="true" data-testid="garage-card-photo">
        <Media
          src={sheet.cover_image_url ?? undefined}
          alt=""
          className="h-full w-full"
          fallback="car"
          sizes="(min-width: 640px) 360px, 120px"
          focal={sheet.cover_focal}
          eager={eager}
        />
      </Link>
      <div className="gcard__body">
        <h2 id={`gcard-${sheet.id}`} className="gcard__name">
          <Link href={manage}>{title}</Link>
        </h2>
        <FactLine
          facts={[
            { n: sheet.mods, label: sheet.mods === 1 ? "mod" : "mods" },
            { n: sheet.partsLive, label: "for sale" },
            { n: sheet.partsSold, label: "sold" },
          ]}
        />
        {sheet.catalogued ? (
          <p className="gcard__listed">
            {listed ? `${listed} · ` : null}
            <Link href={sheet.partsHref}>
              {listed && count ? (count === 1 ? "Shop it →" : "Shop them →") : listed ? "Shop parts →" : "Shop parts for it →"}
            </Link>
          </p>
        ) : (
          // A car the catalogue doesn't know: nothing is matched to it, so
          // nothing is counted, and the line says what to fix.
          <p className="gcard__listed">
            Not in the catalogue, so no part is matched to it ·{" "}
            <Link href={`/garage/${sheet.id}/edit`}>Check its make and model →</Link>
          </p>
        )}
        <div className="gcard__actions">
          <ButtonLink href={`/sell?car=${sheet.id}`}>List a part</ButtonLink>
          <TextLink href={manage} tone="quiet" press>
            Manage →
          </TextLink>
        </div>
      </div>
    </article>
  );
}
