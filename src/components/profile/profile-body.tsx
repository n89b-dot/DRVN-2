import Link from "next/link";
import type { ReactNode } from "react";

import {
  ButtonLink,
  EmptyState,
  Note,
  ObjectRow,
  RatingStars,
  RowList,
  type SheetTab,
  SheetTabs,
  TextLink,
  TileHead,
  VehicleCard,
} from "@/components/ui";
import type { ProfileVehicle, ProfileView } from "@/lib/profile-data";

/** "3 parts off it for sale"; nothing when none are, or they could not be counted. */
function offItLine(car: ProfileVehicle): string | null {
  if (!car.partsForSale) return null;
  return `${car.partsForSale} ${car.partsForSale === 1 ? "part" : "parts"} off it for sale`;
}

/** A car as the profile shows it: a row to its own page. */
function CarRow({ car }: { car: ProfileVehicle }) {
  return (
    <VehicleCard
      vehicle={{ id: car.id, slug: car.slug, year: car.year, make: car.make, model: car.model, cover_image_url: car.cover }}
      meta={offItLine(car)}
    />
  );
}

function ReviewRows({ view, basePath, firstName }: { view: ProfileView; basePath: string; firstName: string }) {
  if (view.reviews.length === 0) {
    return (
      <EmptyState title="No reviews yet">Reviews appear here after {firstName} completes a sale.</EmptyState>
    );
  }
  return (
    <>
      <RowList>
        {view.reviews.map((review) => (
          <ObjectRow
            key={review.id}
            title={
              review.reviewerUsername ? (
                <Link href={`/u/${review.reviewerUsername}`} className="hover:underline">
                  {review.reviewerName}
                </Link>
              ) : (
                review.reviewerName
              )
            }
            meta={
              <>
                <RatingStars rating={review.rating} /> · {review.date}
              </>
            }
          >
            {review.body && <p className="mt-1 max-w-[62ch] text-body text-ink-2">{review.body}</p>}
          </ObjectRow>
        ))}
      </RowList>
      {view.reviewsHasMore && (
        <p className="mt-4">
          <TextLink href={`${basePath}?view=reviews&reviewsPage=${view.reviewsPage + 1}`}>Show more reviews →</TextLink>
        </p>
      )}
    </>
  );
}

/**
 * A profile's tabs: Overview · Garage · Parts · Reviews, and Saved for the
 * member themself (P-3).
 *
 * Overview (P-4) is their main car as a row, then up to eight of their parts
 * for sale as the Marketplace's cards. Garage is every public car as a row,
 * each to its own page. Parts is their shop (P-6), with their note above it
 * (P-8). Tab state is in the address (`?view=`), and the old keys still open
 * the right tab (profile-href).
 */
export function ProfileBody({
  view,
  initialTab,
  basePath,
  firstName,
  overviewParts,
  partsForSale,
  partsPanel,
  storeNote,
  savedHref,
  isOwner = false,
}: {
  view: ProfileView;
  initialTab?: string;
  /** Profile URL ("/u/handle"): the tabs' links are built off it. */
  basePath: string;
  /** "Kaito", for the empty Reviews line. */
  firstName: string;
  /** Up to eight parts for sale as cards, drawn by the route; null with none. */
  overviewParts?: ReactNode;
  /** How many are for sale, for "All parts →" past the eight. */
  partsForSale?: number | null;
  /** The shop (P-6), drawn by the route, which can query. */
  partsPanel: ReactNode;
  /** One short note above the shop (P-8). */
  storeNote?: string | null;
  /** The member's own profile: a Saved tab that points at /saved. */
  savedHref?: string;
  /** The member's own profile: the Garage tab ends with a way to manage them. */
  isOwner?: boolean;
}) {
  const main = view.vehicles[0];
  const more = view.vehicles.length > 1;

  const overview = (
    <div className="grid gap-8">
      {main && (
        <section className="grid gap-3" aria-label={more ? "Main car" : "Car"}>
          <TileHead
            as="h2"
            label={more ? "Main car" : "Car"}
            end={more ? <TextLink href={`${basePath}?view=garage`}>All {view.vehicles.length} cars →</TextLink> : undefined}
          />
          <CarRow car={main} />
        </section>
      )}
      {overviewParts && (
        <section className="grid gap-3" aria-label="For sale">
          <TileHead
            as="h2"
            label="For sale"
            end={(partsForSale ?? 0) > 8 ? <TextLink href={`${basePath}?view=parts`}>All parts →</TextLink> : undefined}
          />
          {overviewParts}
        </section>
      )}
      {!main && !overviewParts && (
        <EmptyState icon="garage" title="Nothing here yet">
          Their cars and the parts they sell show up here.
        </EmptyState>
      )}
    </div>
  );

  const garage =
    view.vehicles.length === 0 ? (
      <EmptyState icon="garage" title="No cars yet">
        Cars added to the garage show up here.
      </EmptyState>
    ) : (
      <div className="grid gap-3">
        <ul className="grid gap-3" aria-label="Cars">
          {view.vehicles.map((car) => (
            <li key={car.id}>
              <CarRow car={car} />
            </li>
          ))}
        </ul>
        {isOwner && (
          <p>
            <TextLink href="/garage">Manage them in your Garage →</TextLink>
          </p>
        )}
      </div>
    );

  const tabs: SheetTab[] = [
    { key: "overview", label: "Overview", panel: <div className="mt-6">{overview}</div> },
    { key: "garage", label: "Garage", panel: <div className="mt-6">{garage}</div> },
    {
      key: "parts",
      label: "Parts",
      panel: (
        <div className="mt-6">
          {storeNote && (
            <Note plain className="mb-4">
              {storeNote}
            </Note>
          )}
          {partsPanel}
        </div>
      ),
    },
    {
      key: "reviews",
      label: "Reviews",
      panel: (
        <div className="mt-6">
          <ReviewRows view={view} basePath={basePath} firstName={firstName} />
        </div>
      ),
    },
    ...(savedHref
      ? [
          {
            key: "saved",
            label: "Saved",
            panel: (
              <div className="mt-6">
                <EmptyState
                  title="Your saved parts and cars live on one page."
                  action={
                    <ButtonLink href={savedHref} variant="live">
                      Open Saved →
                    </ButtonLink>
                  }
                >
                  Only you see what you&apos;ve saved; it isn&apos;t part of your public profile.
                </EmptyState>
              </div>
            ),
          } satisfies SheetTab,
        ]
      : []),
  ];

  return (
    <div className="mt-8">
      <SheetTabs tabs={tabs} initialTab={initialTab} label="Profile sections" />
    </div>
  );
}
