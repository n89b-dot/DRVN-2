"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent } from "react";

import { Media, Ruler } from "@/components/ui";
import type { VehicleSummary } from "@/components/ui/vehicle-card";
import { cx } from "@/lib/format";
import { inPlace } from "@/lib/plain-click";
import { carTitle } from "@/lib/vehicles/label";

/**
 * What a car is called in the phone's line: its model, where the sentence
 * above has the full name. With its year when another of the member's cars
 * has the same model; its full name when it has no model to go by.
 */
function shortName(car: VehicleSummary, cars: VehicleSummary[]): string {
  const model = car.model?.trim();
  if (!model) return carTitle(car);
  const shared = cars.some((other) => other.slug !== car.slug && other.model?.trim().toLowerCase() === model.toLowerCase());
  return shared && car.year ? `${car.year} ${model}` : model;
}

/** Whose parts a wall shows: everyone's, one of your cars, or sellers you follow. */
export type CarBandChoice = "all" | "following" | `car:${string}`;

/**
 * CarBand — DESIGN.md, "Signature pieces": your cars as a line of large
 * words with their photos, on a Ruler. Home's first step (PRD H-15): All
 * parts, each of your cars (its photo and full name), then Following. The
 * chosen one is black with its photo in colour; the rest are grey, their
 * photos grey too. A car with no photo has the grey block with the garage
 * mark. The chosen car's name wraps onto the lines it needs and is never
 * cut: a car is its full name. The others keep to two lines, so one long
 * name does not make the band taller for everyone; choosing one shows it
 * whole.
 *
 * Each choice is a link to its own address (`hrefFor`) in a labelled group,
 * the chosen one `aria-current`, so the Ruler's needle stands under it. A
 * plain press is the caller's to answer (`onChoose`); before the page's
 * script is ready, or in a new tab, the link opens as any link does. It is
 * never read ahead. The band scrolls sideways when it is wider than the
 * screen, with the next choice showing; the Left and Right arrow keys move
 * between choices.
 *
 * On a phone (900 and down) the band is a quiet line of smaller words with
 * no ticks, close under the sentence that names the chosen car in full. A
 * car there is called by its model ("M4 Competition"), with its year when
 * two of the member's cars share a model; its link is still named in full
 * for a screen reader. The line moves only as far as shows the chosen one.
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

  const choice = (value: CarBandChoice, name: string, car?: VehicleSummary) => {
    const short = car ? shortName(car, cars) : null;
    return (
      <Link
        key={value}
        href={hrefFor(value)}
        prefetch={false}
        draggable={false}
        className="carband__who"
        aria-current={chosen === value ? "true" : undefined}
        aria-label={short && short !== name ? name : undefined}
        onClick={inPlace(() => onChoose(value))}
      >
        {car && <Media src={car.cover_image_url ?? undefined} alt="" sizes="60px" fallback="car" focal={car.cover_focal} className="carband__img" />}
        {short && short !== name ? (
          <>
            <span className={cx("carband__name carband__full", chosen !== value && "clamp2")}>{name}</span>
            <span className="carband__name carband__short">{short}</span>
          </>
        ) : (
          <span className={cx("carband__name", chosen !== value && "clamp2")}>{name}</span>
        )}
      </Link>
    );
  };

  return (
    <Ruler className={className ? `carband ${className}` : "carband"}>
      <div ref={row} className="carband__in" role="group" aria-label={label} onKeyDown={onKeyDown}>
        {choice("all", "All parts")}
        {cars.map((car) => choice(`car:${car.slug}`, carTitle(car), car))}
        {choice("following", "Following")}
      </div>
    </Ruler>
  );
}
