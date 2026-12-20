import Link from "next/link";
import { Children, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { carTitle } from "@/lib/vehicles/label";

import { Icon } from "./icons";
import { Media } from "./primitives";

export type VehicleSummary = {
  id: string;
  slug: string;
  year?: number | null;
  make?: string | null;
  model?: string | null;
  cover_image_url?: string | null;
  /** The cover's saved framing (lib/cars/focal): kept in every crop. */
  cover_focal?: { x: number | null; y: number | null } | null;
};

/**
 * A car as one whole-row link (to its page unless `href` says where).
 *
 * `row`: a raised block with the car's photo at 4:3, its name at row-title
 * size, a grey `detail` line (what is on it) and a bold `meta` line ("3
 * parts off it for sale"). With no photo the photo is the grey block with
 * the garage mark. Nothing is written on the photo.
 *
 * The Garage's card for a car is deliberately NOT this component — it's the
 * feature-level `GarageCarCard` (`.gcard`), which holds three links (Shop
 * them, List a part, Manage) where this is one whole-row link.
 */
export function VehicleCard({
  vehicle,
  meta,
  detail,
  detailMore = 0,
  href,
  form = "row",
  label,
  after,
}: {
  vehicle: VehicleSummary;
  /** The last line. `row`: bold, what the car offers ("3 parts off it for
   *  sale"). `source`: grey, whose car it is. */
  meta?: string | null;
  /** `row` only: a grey line under the name, what is on the car
   *  ("Cusco · HKS · Apexi"). */
  detail?: string | null;
  /** `row` only: how many more there are than `detail` names, as a quieter
   *  "+3 more" at the end of its line. */
  detailMore?: number;
  /** Overrides the build-page link when the caller carries navigation
   *  context, e.g. a listing's "Came off this car" keeps its way back, or
   *  Home's row opening the Marketplace on the car. */
  href?: string;
  /** `row` — Home's dashboard row. `source` — the car a part came off, on
   *  the part page: a raised block with a small square photo (the grey block
   *  with the garage mark when there is none), a grey line above the car's
   *  name and a chevron. Nothing is written on the car's photo. */
  form?: "row" | "source";
  /** The grey line above the name, in the `source` form ("Came off this car"). */
  label?: string;
  /** Below the link, inside the same block (the part's fit line). */
  after?: ReactNode;
}) {
  const title = carTitle(vehicle);
  const link = (
    <Link href={href ?? `/cars/${vehicle.slug}`} className={cx("vehicle", `vehicle--${form}`)}>
      <span className="vehicle__img" data-testid="vehicle-photo">
        <Media
          src={vehicle.cover_image_url ?? undefined}
          alt={title}
          className="h-full w-full"
          fallback="car"
          role="vehicle"
          focal={vehicle.cover_focal}
        />
      </span>
      <span className="vehicle__body min-w-0">
        {label ? <span className="vehicle__label">{label}</span> : null}
        <span className="vehicle__name block">{title}</span>
        {form === "row" && detail ? (
          <span className="vehicle__detail">
            {detail}
            {detailMore > 0 ? <span className="vehicle__more"> +{detailMore} more</span> : null}
          </span>
        ) : null}
        {meta && <span className="vehicle__stats">{meta}</span>}
      </span>
      {form === "source" ? (
        <span className="vehicle__go" aria-hidden="true">
          <Icon name="chevron-right" />
        </span>
      ) : null}
    </Link>
  );
  if (form !== "source") return link;
  return (
    <div className="vehicle-source">
      {link}
      {after}
    </div>
  );
}

/**
 * VehicleCard rows as a list: one column on a phone, then as many as fit at
 * 420px or more each, so a wide page shows two across. Each child is one
 * row; a single car takes about half the width, not the whole page.
 */
export function VehicleList({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <ul className="vehicles" aria-label={label}>
      {Children.toArray(children).map((child, i) => (
        <li key={i}>{child}</li>
      ))}
    </ul>
  );
}
