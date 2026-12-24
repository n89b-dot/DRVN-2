"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

import { Media, Ruler } from "@/components/ui";
import type { VehicleSummary } from "@/components/ui/vehicle-card";
import { durations } from "@/lib/motion";
import { createMovement, type Movement } from "@/lib/motion/movement";
import { inPlace } from "@/lib/plain-click";
import { carTitle, vehicleLabel } from "@/lib/vehicles/label";

/** Where a choice stands in the band, and how wide its photo is. */
type Place = { left: number; photo: number };

const px = (value: string) => Number.parseFloat(value) || 0;
const placesIn = (row: HTMLElement) =>
  new Map(
    Array.from(row.querySelectorAll<HTMLElement>(".carband__who"), (who): [HTMLElement, Place] => [
      who,
      { left: who.offsetLeft, photo: who.querySelector<HTMLElement>(".carband__img")?.offsetWidth ?? 0 },
    ]),
  );

/**
 * The last photo shrinks back at once, and the chosen one swells as the row
 * brings it under the needle: grown any sooner, a car that comes in from the
 * side has done its growing before it can be seen. The page is laid out at
 * its new sizes at once, so the Ruler can aim at where the chosen car will
 * rest; this draws the way there, from where each thing was last seen, so
 * the next tap can interrupt it part way.
 */
function useGrow(row: { readonly current: HTMLElement | null }, chosen: CarBandChoice) {
  const places = useRef<Map<HTMLElement, Place> | null>(null);
  const movement = useRef<Movement | null>(null);

  // The places follow the band's own changes of size (its font, the window).
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    places.current = placesIn(el);
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => (places.current = placesIn(el))) : null;
    resize?.observe(el);
    return () => {
      resize?.disconnect();
      movement.current?.stop();
    };
  }, [row]);

  useLayoutEffect(() => {
    const el = row.current;
    const before = places.current;
    if (!el || !before) return;
    const now = placesIn(el);
    places.current = now;
    const moves = [...now].flatMap(([who, to]) => {
      const from = before.get(who);
      if (!from) return [];
      // Part way through the last movement, it starts from where it is.
      const photo = who.querySelector<HTMLElement>(".carband__img");
      const shift = from.left + px(getComputedStyle(who).translate) - to.left;
      const seen = photo ? from.photo * (px(getComputedStyle(photo).scale) || 1) : 0;
      return [{ who, photo, shift, seen, width: to.photo }];
    });
    movement.current?.stop();
    if (!moves.some(({ shift, seen, width }) => shift || seen !== width)) return;
    const next = (movement.current = createMovement());
    const page = getComputedStyle(document.documentElement);
    const curve = (name: string, or: string) => page.getPropertyValue(name).trim() || or;
    const back = { duration: durations.slide * 1000, easing: curve("--ease-settle", "ease-out") };
    // It waits at the size it was seen at (`fill`) until it starts.
    const swell = {
      duration: durations.swell * 1000,
      delay: durations.swellStart * 1000,
      easing: curve("--ease-swell", "ease-in-out"),
      fill: "backwards" as const,
    };
    const glide = (el: HTMLElement, by: number, options: KeyframeAnimationOptions) => {
      if (by) next.play(el, [{ translate: `${by}px 0` }, { translate: "0 0" }], options);
    };
    for (const { who, photo, shift, seen, width } of moves) {
      // Pushed along by a photo that grows, or drawn in by one that shrinks:
      // each keeps pace with its own. What is past both stays where it is.
      glide(who, shift, shift < 0 ? swell : back);
      if (!photo || !width || seen === width) continue;
      const options = seen < width ? swell : back;
      next.play(photo, [{ scale: `${seen / width}` }, { scale: "1" }], options);
      const name = who.querySelector<HTMLElement>(".carband__name");
      if (name) glide(name, seen - width, options);
    }
  }, [row, chosen]);
}

/** Whose parts a wall shows: everyone's, one of your cars, or sellers you follow. */
export type CarBandChoice = "all" | "following" | `car:${string}`;

/** The small line: the year and make, when there is a model to stand under them. */
const over = (car: VehicleSummary) => (car.model?.trim() ? vehicleLabel({ year: car.year, make: car.make }) : "");
const nameOf = (car: VehicleSummary) => car.model?.trim() || carTitle(car);

/**
 * CarBand — DESIGN.md, "Signature pieces": your cars in a line, each its
 * photo and its full name, on a Ruler. Home's first step (PRD H-15): All
 * parts, each of your cars, then Following. A name is two lines: the year
 * and make, small, over the model. All parts and Following are one larger
 * line. The chosen one is black with its photo in
 * colour; the rest are grey, their photos grey too. A car with no photo has
 * the grey block with the garage mark. The chosen car's name wraps onto the
 * lines it needs and is never cut: a car is its full name. The others keep
 * to two lines, so one long name does not make the band taller for everyone;
 * choosing one shows it whole.
 *
 * The chosen car's photo is larger. When the choice changes the last one
 * shrinks back first, then the chosen one swells into colour as it comes
 * under the needle, and the names keep pace (`useGrow`). The band always keeps the larger photo's height,
 * so nothing under it moves. With reduce motion on it is a cut.
 *
 * Each choice is a link to its own address (`hrefFor`) in a labelled group,
 * the chosen one `aria-current`, so the Ruler's needle stands under it. A
 * plain press is the caller's to answer (`onChoose`); before the page's
 * script is ready, or in a new tab, the link opens as any link does. It is
 * never read ahead. The band scrolls sideways when it is wider than the
 * screen, with the next choice showing; the Left and Right arrow keys move
 * between choices.
 */
export function CarBand({
  cars,
  chosen,
  hrefFor,
  onChoose,
  label = "Whose parts to show",
  className,
}: {
  /** The member's cars, in garage order. None: All parts and Following only. */
  cars: VehicleSummary[];
  chosen: CarBandChoice;
  /** The address of a choice: the same one `onChoose` goes to. */
  hrefFor: (choice: CarBandChoice) => string;
  onChoose: (choice: CarBandChoice) => void;
  /** What the group is called for a screen reader. */
  label?: string;
  className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  useGrow(row, chosen);

  // Left and Right move between choices, as along a dial; Tab still reaches each.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const choices = Array.from(row.current?.querySelectorAll<HTMLAnchorElement>(".carband__who") ?? []);
    const at = choices.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    const next = choices[at + (event.key === "ArrowRight" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  const choice = (value: CarBandChoice, words: string, car?: VehicleSummary) => (
    <Link
      key={value}
      href={hrefFor(value)}
      prefetch={false}
      draggable={false}
      className="carband__who"
      aria-current={chosen === value ? "true" : undefined}
      onClick={inPlace(() => onChoose(value))}
    >
      {car && <Media src={car.cover_image_url ?? undefined} alt="" sizes="(min-width: 768px) 108px, 84px" fallback="car" focal={car.cover_focal} className="carband__img" />}
      <span className="carband__name">
        {car && over(car) && <span className="carband__make">{over(car)} </span>}
        <span className={car ? "carband__model" : "carband__word"}>{words}</span>
      </span>
    </Link>
  );

  return (
    <Ruler className={className ? `carband ${className}` : "carband"}>
      <div ref={row} className="carband__in" role="group" aria-label={label} onKeyDown={onKeyDown}>
        {choice("all", "All parts")}
        {cars.map((car) => choice(`car:${car.slug}`, nameOf(car), car))}
        {choice("following", "Following")}
      </div>
    </Ruler>
  );
}
