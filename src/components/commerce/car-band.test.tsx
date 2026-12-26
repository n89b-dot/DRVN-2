// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { VehicleSummary } from "@/components/ui/vehicle-card";

import { CarBand, type CarBandChoice } from "./car-band";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const golf: VehicleSummary = { id: "c1", slug: "golf-r-2019", year: 2019, make: "Volkswagen", model: "Golf R", cover_image_url: "https://example.test/golf.jpg" };
const giulia: VehicleSummary = { id: "c2", slug: "giulia-2019", year: 2019, make: "Alfa Romeo", model: "Giulia Quadrifoglio", cover_image_url: null };
const hrefFor = (choice: CarBandChoice) => `/home?whose=${choice}`;

const draw = (cars: VehicleSummary[], chosen: CarBandChoice = "all") => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<CarBand cars={cars} chosen={chosen} hrefFor={hrefFor} onChoose={() => {}} />);
  return host;
};
const words = (el: Element) => el.textContent!.replace(/\s+/g, " ").trim();
/** The links a member can reach, and whether the row of cars is open. */
const read = (host: Element) => {
  const links = [...host.querySelectorAll("a")];
  const closed = host.querySelector("[inert]");
  const reached = links.filter((a) => !a.closest("[inert]"));
  return {
    names: reached.map(words),
    chosen: reached.filter((a) => a.getAttribute("aria-current") === "true").map(words),
    open: Boolean(host.querySelector("[data-open]")) && !closed,
    addresses: reached.map((a) => a.getAttribute("href")),
  };
};

const styles = readFileSync(join(process.cwd(), "src/app/styles/09-states-content.css"), "utf8");
/** The first rule with this selector. */
const rule = (selector: string) => styles.split(`\n  ${selector} {`)[1]?.split("}")[0] ?? "";

describe("CarBand", () => {
  it("is three tabs; the cars stay out of reach until My cars is chosen (Neil, 26 Dec 2026)", () => {
    for (const chosen of ["all", "following"] as const) {
      const band = read(draw([golf, giulia], chosen));
      expect(band.names).toEqual(["All parts", "My cars", "Following"]);
      expect(band.chosen).toEqual([chosen === "all" ? "All parts" : "Following"]);
      expect(band.open).toBe(false);
    }
    // Hidden by the stylesheet too, so a browser without `inert` never reaches one.
    expect(rule(".carband__fold")).toMatch(/visibility: hidden/);
    expect(rule(".carband__fold[data-open]")).toMatch(/visibility: visible/);
  });

  it("with a car chosen, My cars is lit and every car is in the row by its full name", () => {
    const band = read(draw([golf, giulia], "car:giulia-2019"));
    expect(band.open).toBe(true);
    expect(band.names).toEqual(["All parts", "My cars", "Following", "2019 Volkswagen Golf R", "2019 Alfa Romeo Giulia Quadrifoglio"]);
    expect(band.chosen).toEqual(["My cars", "2019 Alfa Romeo Giulia Quadrifoglio"]);
  });

  it("every choice is a link to the caller's address for it, so it works before the page's script does", () => {
    // My cars goes to the first car.
    expect(read(draw([golf, giulia])).addresses).toEqual(["/home?whose=all", "/home?whose=car:golf-r-2019", "/home?whose=following"]);
  });

  it("says My car with one car, and has no such tab with none", () => {
    expect(read(draw([golf])).names).toEqual(["All parts", "My car", "Following"]);
    const none = draw([], "following");
    expect(read(none)).toMatchObject({ names: ["All parts", "Following"], chosen: ["Following"] });
    expect(none.querySelectorAll("a")).toHaveLength(2);
  });

  it("shows a car by its own photo beside its name; one with none keeps its place", () => {
    const [first, second] = draw([golf, giulia], "car:golf-r-2019").querySelectorAll(".carband__who");
    expect(first.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(second.querySelector("img")).toBeNull();
    expect(second.querySelector(".carband__img")).not.toBeNull();
  });

  it("is a labelled group on a Ruler that can be slid", () => {
    const band = draw([golf]);
    expect(band.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Whose parts to show");
    expect(band.querySelector(".ruler__needle")).not.toBeNull();
    // For the eye and the finger only: the links are the way in for everyone else.
    expect(band.querySelector(".ruler__grip")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("never cuts the chosen car's long name; the others keep to two lines (round 9, 21)", () => {
    const estate: VehicleSummary = { id: "c3", slug: "e55", year: 2004, make: "Mercedes-Benz", model: "E 55 AMG Estate 4MATIC Designo Edition", cover_image_url: null };
    expect(read(draw([estate], "car:e55")).names).toContain("2004 Mercedes-Benz E 55 AMG Estate 4MATIC Designo Edition");
    // Not chosen, each of its two lines is cut short, so the row stays its height (round 9 review).
    expect(rule(".carband__make,\n  .carband__model")).toMatch(/white-space: nowrap/);
    expect(rule('.carband__who[aria-current="true"] .carband__make,\n  .carband__who[aria-current="true"] .carband__model')).toMatch(/white-space: normal/);
  });

  it("sets the year and make over the model; with no model there is one line", () => {
    const lines = (car: VehicleSummary) => [...draw([car], `car:${car.slug}`).querySelector(".carband__name")!.children].map(words);
    expect(lines(giulia)).toEqual(["2019 Alfa Romeo", "Giulia Quadrifoglio"]);
    expect(lines({ id: "c4", slug: "bare", year: 1994, make: "Toyota", model: "", cover_image_url: null })).toEqual(["1994 Toyota"]);
  });
});

describe("CarBand, used", () => {
  let root: Root;
  let host: HTMLElement;
  const onChoose = vi.fn();
  const show = (chosen: CarBandChoice, cars = [golf, giulia]) =>
    act(() => root.render(<CarBand cars={cars} chosen={chosen} hrefFor={hrefFor} onChoose={onChoose} />));
  const start = (chosen: CarBandChoice) => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    show(chosen);
  };
  const link = (name: string) => [...host.querySelectorAll("a")].find((a) => words(a) === name)!;
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    onChoose.mockClear();
  });

  it("My cars goes back to the car last looked at, while it is still in the garage", () => {
    start("all");
    act(() => link("My cars").click());
    expect(onChoose).toHaveBeenLastCalledWith("car:golf-r-2019");
    show("car:giulia-2019");
    show("following");
    expect(read(host).open).toBe(false);
    act(() => link("My cars").click());
    expect(onChoose).toHaveBeenLastCalledWith("car:giulia-2019");
    show("all", [golf]);
    act(() => link("My car").click());
    expect(onChoose).toHaveBeenLastCalledWith("car:golf-r-2019");
  });

  it("Left and Right go along the tabs and, only while it is open, on into the cars", () => {
    start("all");
    const right = () => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    link("My cars").focus();
    right();
    expect(words(document.activeElement!)).toBe("Following");
    right();
    expect(words(document.activeElement!), "the closed row is not reached").toBe("Following");
    show("car:golf-r-2019");
    right();
    expect(words(document.activeElement!)).toBe("2019 Volkswagen Golf R");
  });
});
