import { TextLink } from "@/components/ui";

/**
 * The sheet's tool rail: Manage, List a part and Parts for this car (G-6:
 * the Marketplace opened on this car), as quiet links. With two cars, equal
 * buttons per sheet were identical controls in a column, and the sheet's
 * name already opens the car.
 */
export function SheetActions({ carId, partsHref }: { carId: string; partsHref?: string }) {
  return (
    <div className="gsheet__rail" data-testid="sheet-tools">
      <TextLink href={`/garage/${carId}/edit`}>
        Manage
      </TextLink>
      <TextLink href={`/sell?car=${carId}`}>
        List a part
      </TextLink>
      {partsHref && (
        <TextLink href={partsHref}>
          Parts for this car
        </TextLink>
      )}
    </div>
  );
}
