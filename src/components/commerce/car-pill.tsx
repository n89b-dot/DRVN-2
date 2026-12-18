import Link from "next/link";

import { Media } from "@/components/ui";
import type { CarFocal } from "@/lib/cars/focal";
import { carTitle } from "@/lib/vehicles/label";

/**
 * One of the member's cars as a grey pill you press: the car's own photo in
 * a small round, then its full name (year make model), which wraps rather
 * than being cut. It goes where the pill says (the car's mods in the
 * Garage). No photo draws the no-photo mark.
 */
export function CarPill({
  car,
  href,
}: {
  car: { year: number | null; make: string | null; model: string | null; cover: string | null; focal?: CarFocal | null };
  href: string;
}) {
  return (
    <Link href={href} className="carpill">
      <span className="carpill__img" aria-hidden="true">
        <Media src={car.cover ?? undefined} alt="" className="h-full w-full" sizes="40px" fallback="car" focal={car.focal} />
      </span>
      <span className="carpill__name">{carTitle(car)}</span>
    </Link>
  );
}
