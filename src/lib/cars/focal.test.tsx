import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CarBand } from "@/components/commerce/car-band";
import { ProfileHeader } from "@/components/ui/patterns";
import { VehicleCard } from "@/components/ui/vehicle-card";

import { profileBanner } from "./banner";
import { carFocal } from "./focal";

vi.mock("next/link", () => ({ default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));

/** One saved framing, used wherever a car's cover is drawn (round 9, 19). */
const focal = { x: 0.2, y: 0.7 };
const kept = "object-position:20% 70%";
const car = { id: "c1", slug: "golf-r", year: 2019, make: "Volkswagen", model: "Golf R", cover_image_url: "https://img.test/golf.jpg", cover_focal: focal };

describe("a car cover's saved framing", () => {
  it("reads off the car row, and none saved means none", () => {
    expect(carFocal({ cover_focal_x: 0.2, cover_focal_y: 0.7 })).toEqual(focal);
    expect(carFocal({ cover_focal_x: null, cover_focal_y: null })).toBeNull();
  });

  it("the profile's banner carries the framing of the car it borrows", () => {
    const banner = profileBanner([{ id: "c1", created_at: "2026-01-01", is_public: true, cover_image_url: "https://img.test/golf.jpg", cover_focal_x: 0.2, cover_focal_y: 0.7 }], "c1");
    expect(banner).toEqual({ url: "https://img.test/golf.jpg", focal });
  });

  it("Home's band, the profile lead and a car row all keep it", () => {
    expect(renderToStaticMarkup(<CarBand cars={[car]} chosen="all" onChoose={() => {}} />)).toContain(kept);
    expect(renderToStaticMarkup(<ProfileHeader name="Kaito" carPhotoUrl={car.cover_image_url} carPhotoFocal={focal} />)).toContain(kept);
    expect(renderToStaticMarkup(<VehicleCard vehicle={car} />)).toContain(kept);
  });
});
