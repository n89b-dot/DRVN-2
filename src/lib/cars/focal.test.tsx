import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CarBand } from "@/components/commerce/car-band";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { ObjectRow } from "@/components/ui/object-row";
import { ProfileHeader } from "@/components/ui/patterns";
import { VehicleCard } from "@/components/ui/vehicle-card";

import { profileBanner } from "./banner";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { carFocal, COVER_FRAMES } from "./focal";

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
    expect(renderToStaticMarkup(<CarBand cars={[car]} chosen="all" hrefFor={() => "/home"} onChoose={() => {}} />)).toContain(kept);
    expect(renderToStaticMarkup(<ProfileHeader name="Kaito" carPhotoUrl={car.cover_image_url} carPhotoFocal={focal} />)).toContain(kept);
    expect(renderToStaticMarkup(<VehicleCard vehicle={car} />)).toContain(kept);
  });

  it("a saved car's row and a choice of car keep it too", () => {
    expect(renderToStaticMarkup(<ObjectRow media={{ src: car.cover_image_url, alt: "", focal }}>Golf R</ObjectRow>)).toContain(kept);
    expect(
      renderToStaticMarkup(
        <ChoiceGroup id="c" name="c" legend="Source car" look="rows" options={[{ value: "c1", label: "From my Golf R", photo: car.cover_image_url, focal }]} value="c1" onChange={() => {}} />,
      ),
    ).toContain(kept);
  });

  it("Saved, a part's page, Home's whose and Sell read the framing and draw with it", () => {
    const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
    for (const file of ["src/app/(product)/saved/page.tsx", "src/app/(discover)/listings/[id]/page.tsx", "src/app/(product)/sell/page.tsx"]) {
      expect(read(file), file).toMatch(/cover_focal_x, cover_focal_y/);
    }
    expect(read("src/app/(product)/sell/sell-form.tsx")).toMatch(/focal: carFocal\(car\)/);
    expect(read("src/app/(product)/home/wall.tsx")).toMatch(/focal=\{car\?\.cover_focal\}/);
  });

  it("Home's band is drawn 3:2 at every size, as Frame the cover previews it", () => {
    expect(COVER_FRAMES.find((f) => f.label === "Home")?.ratio).toBe("aspect-[3/2]");
    const css = readFileSync(join(process.cwd(), "src/app/styles/09-states-content.css"), "utf8");
    const sizes = [...css.matchAll(/\.carband__img \{[^}]*?width: (\d+)px;\s*height: (\d+)px;/g)].map((m) => Number(m[1]) / Number(m[2]));
    expect(sizes.length).toBeGreaterThanOrEqual(2);
    for (const ratio of sizes) expect(ratio).toBeCloseTo(1.5);
  });
});
