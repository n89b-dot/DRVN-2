import Link from "next/link";
import type { ReactNode } from "react";

import { Avatar, FactLine, Media, MEDIA_SIZES, Statement, type LineFact } from "@/components/ui";
import { cx } from "@/lib/format";
import { carTitle, type VehicleParts } from "@/lib/vehicles/label";

/**
 * A car's name and what can be done with it, beside its photo (G-8, W-9):
 * the photo on the left with nothing on it, and beside it a grey line saying
 * whose car it is (or a grey pill with who built it, linked to them), the name as the page's statement with the year in grey,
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
  by,
  color,
  tags,
  actions,
  facts,
  titleAs = "h1",
  compact = false,
  className,
}: {
  car: Pick<VehicleParts, "year" | "make" | "model"> & {
    cover_image_url?: string | null;
    cover_focal?: { x: number | null; y: number | null } | null;
  };
  /** The grey line above the name: "Your car". */
  label?: ReactNode;
  /** Who built it, on someone else's car (W-9): a grey pill with their
   *  photo and name, linked to them. Drawn in place of `label`. */
  by?: { name: string; href: string; avatarUrl?: string | null };
  color?: string | null;
  tags?: string[];
  /** The buttons: one black, the rest grey. */
  actions?: ReactNode;
  /** "3 mods on it · 2 photos". Zeros are left out. */
  facts?: LineFact[];
  /** `h2` where the page has its own h1 above (Manage: "Manage", then the car). */
  titleAs?: "h1" | "h2";
  /** Says which car a task is about, without outweighing the task (Manage):
   *  a small photo beside the name at every width, the name smaller and all
   *  in ink, year included. The garage and the car's own page keep the
   *  large head. */
  compact?: boolean;
  /** Spacing from what sits above it. */
  className?: string;
}) {
  const year = car.year ? String(car.year) : "";
  const rest = carTitle({ make: car.make, model: car.model });
  const meta = [color, tags?.length ? tags.join(" · ") : null].filter(Boolean) as string[];
  return (
    <section className={cx("carintro", compact && "carintro--compact", className)} aria-label={carTitle(car) || "This car"}>
      <div className="carintro__photo" data-testid="car-photo">
        <Media
          src={car.cover_image_url ?? undefined}
          alt=""
          className="h-full w-full"
          fallback="car"
          sizes={compact ? "(min-width: 768px) 248px, 96px" : MEDIA_SIZES.feature}
          focal={car.cover_focal}
          eager
          develops={!compact}
        />
      </div>
      <div className="carintro__body">
        {by ? (
          <Link href={by.href} className="carintro__by">
            <Avatar size="xs" src={by.avatarUrl} name={by.name} />
            <span>
              Built by <b>{by.name}</b>
            </span>
          </Link>
        ) : label ? (
          <p className="carintro__label">{label}</p>
        ) : null}
        {compact ? (
          <Statement as={titleAs} size="xs" className="carintro__name">
            {carTitle(car)}
          </Statement>
        ) : (
          <Statement as={titleAs} size="l" className="carintro__name">
            {year ? `${year} ` : null}
            {rest ? <strong>{rest}</strong> : null}
          </Statement>
        )}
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
