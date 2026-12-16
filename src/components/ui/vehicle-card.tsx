import Link from "next/link";

import { carTitle } from "@/lib/vehicles/label";

import { Media } from "./primitives";

export type VehicleSummary = {
  id: string;
  slug: string;
  year?: number | null;
  make?: string | null;
  model?: string | null;
  cover_image_url?: string | null;
};

/**
 * The vehicle-as-a-row presentation (Home's Your cars). A user's car is a
 * primary object — it gets prominent section media (large enough to read
 * body shape, stance and colour), never an order-thumbnail: a medium 3:2
 * image leading a whole-row link (the build page unless `href` says where).
 *
 * The Garage's management card is deliberately NOT this component — it's the
 * feature-level `GarageSheetCard` (`.gsheet`), which carries dims, notes,
 * latest-update and order anatomy no other surface needs. (The old unused
 * `card`/`manage` variants that claimed that job were removed.)
 */
export function VehicleCard({
  vehicle,
  meta,
  href,
}: {
  vehicle: VehicleSummary;
  /** One quiet line under the title: what the row is for ("12 parts listed"). */
  meta?: string | null;
  /** Overrides the build-page link when the caller carries navigation
   *  context, e.g. a listing's "Came off this car" keeps its way back, or
   *  Home's row opening the Marketplace on the car. */
  href?: string;
}) {
  const title = carTitle(vehicle);
  return (
    <Link href={href ?? `/cars/${vehicle.slug}`} className="vehicle vehicle--row">
      <span className="vehicle__img" data-testid="vehicle-photo">
        <Media
          src={vehicle.cover_image_url ?? undefined}
          alt={title}
          className="h-full w-full"
          fallbackClassName="plate-undrawn"
          role="vehicle"
        />
      </span>
      <span className="vehicle__body min-w-0">
        <span className="vehicle__name block">{title}</span>
        {meta && <span className="vehicle__stats">{meta}</span>}
      </span>
      <span className="vehicle__go" aria-hidden="true">
        →
      </span>
    </Link>
  );
}
