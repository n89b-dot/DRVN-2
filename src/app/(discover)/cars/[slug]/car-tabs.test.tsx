import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 20: a car page whose mods, parts or photos didn't load
 * says so on that tab, with Try again, never as an empty car.
 */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/cars/my-rx7",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { CarTabs } = await import("./car-tabs");

const draw = (tab: string, unread?: { mods?: boolean; parts?: boolean; photos?: boolean }) =>
  renderToStaticMarkup(
    <CarTabs
      about={null}
      gallery={[]}
      modGroups={[]}
      takenOff={[]}
      forSale={null}
      sold={null}
      carTitle="1993 Mazda RX-7"
      carId="car-1"
      isOwner={false}
      initialTab={tab}
      path="/cars/my-rx7"
      unread={unread}
    />,
  );

describe("a car page's tabs when a read failed (round 9, finding 20)", () => {
  it.each([
    ["build", { mods: true }, "The mods on this car didn&#x27;t load", "No mods listed yet"],
    ["forsale", { parts: true }, "The parts off this car didn&#x27;t load", "Nothing off this car yet"],
    ["gallery", { photos: true }, "This car&#x27;s photos didn&#x27;t load", "No photos yet"],
  ] as const)("%s says so, with Try again, and not that it is empty", (tab, unread, said, empty) => {
    const html = draw(tab, unread);
    expect(html).toContain(said);
    expect(html).toContain(`href="/cars/my-rx7?view=${tab}"`);
    expect(html).not.toContain(empty);
  });

  it("read, and empty, it says so", () => {
    expect(draw("build")).toContain("No mods listed yet");
    expect(draw("gallery")).toContain("No photos yet");
  });
});
