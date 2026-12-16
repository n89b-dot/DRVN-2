import type { ReactNode } from "react";

import { FactLine, Media, MEDIA_SIZES, Statement, type LineFact } from "@/components/ui";
import { cx } from "@/lib/format";
import { carTitle, type VehicleParts } from "@/lib/vehicles/label";

/**
 * A car's name and what can be done with it, beside its photo (G-8, W-9):
 * the photo on the left with nothing on it, and beside it a grey line saying
 * whose car it is, the name as the page's statement with the year in grey,
 * its colour and tags, the actions, and its facts as a line at the foot. On a
 * phone the photo comes first, full width.
 *
 * Nothing is ever drawn inside the photo's box: no name, no scrim, no
 * control. A car with no photo gets the grey block with the garage mark, at
 * the same size.
 */
export function CarHead({
  car,
  label,
  color,
  tags,
  actions,
  facts,
  className,
}: {
  car: Pick<VehicleParts, "year" | "make" | "model"> & {
    cover_image_url?: string | null;
    cover_focal?: { x: number | null; y: number | null } | null;
  };
  /** The grey line above the name: "Your car", or who built it. */
  label?: ReactNode;
  color?: string | null;
  tags?: string[];
  /** The buttons: one black, the rest grey. */
  actions?: ReactNode;
  /** "3 mods on it · 2 photos". Zeros are left out. */
  facts?: LineFact[];
  /** Spacing from what sits above it. */
  className?: string;
}) {
  const year = car.year ? String(car.year) : "";
  const rest = carTitle({ make: car.make, model: car.model });
  const meta = [color, tags?.length ? tags.join(" · ") : null].filter(Boolean) as string[];
  return (
    <section className={cx("carintro", className)} aria-label={carTitle(car) || "This car"}>
      <div className="carintro__photo" data-testid="car-photo">
        <Media
          src={car.cover_image_url ?? undefined}
          alt=""
          className="h-full w-full"
          fallback="car"
          sizes={MEDIA_SIZES.feature}
          focal={car.cover_focal}
          eager
        />
      </div>
      <div className="carintro__body">
        {label ? <p className="carintro__label">{label}</p> : null}
        <Statement as="h1" size="l" className="carintro__name">
          {year ? `${year} ` : null}
          {rest ? <strong>{rest}</strong> : null}
        </Statement>
        {meta.length > 0 && (
          <p className="carintro__meta">
            {meta.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </p>
        )}
        {actions ? <div className="carintro__actions">{actions}</div> : null}
        {facts?.length ? <FactLine facts={facts} className="carintro__facts" /> : null}
      </div>
    </section>
  );
}
