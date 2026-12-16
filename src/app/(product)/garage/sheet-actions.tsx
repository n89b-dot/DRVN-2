import Link from "next/link";

/**
 * The sheet's tool rail: Manage, List a part and Parts for this car (G-6:
 * the Marketplace opened on this car), as quiet links. With two cars, equal
 * buttons per sheet were identical controls in a column, and the sheet's
 * name already opens the car.
 */
export function SheetActions({ carId, partsHref }: { carId: string; partsHref?: string }) {
  return (
    <div className="gsheet__rail" data-testid="sheet-tools">
      <Link href={`/garage/${carId}/edit`} className="jumplink">
        Manage
      </Link>
      <Link href={`/sell?car=${carId}`} className="jumplink">
        List a part
      </Link>
      {partsHref && (
        <Link href={partsHref} className="jumplink">
          Parts for this car
        </Link>
      )}
    </div>
  );
}
