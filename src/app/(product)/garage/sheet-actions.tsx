import Link from "next/link";

/**
 * The sheet's tool rail: Manage and List a part, as quiet links. With two
 * cars, equal buttons per sheet were identical controls in a column, and the
 * sheet's name already opens the car.
 */
export function SheetActions({ carId }: { carId: string }) {
  return (
    <div className="gsheet__rail">
      <Link href={`/garage/${carId}/edit`} className="jumplink">
        Manage
      </Link>
      <Link href={`/sell?car=${carId}`} className="jumplink">
        List a part
      </Link>
    </div>
  );
}
