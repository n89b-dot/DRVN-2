"use client";

import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";

import { ChosenPiece, Ruler } from "@/components/ui";
import type { VehicleSummary } from "@/components/ui/vehicle-card";
import { inPlace } from "@/lib/plain-click";
import { carTitle, vehicleLabel } from "@/lib/vehicles/label";

/** Whose parts a wall shows: everyone's, one of your cars, or sellers you follow. */
export type CarBandChoice = "all" | "following" | `car:${string}`;

/** The small line: the year and make, when there is a model to stand under them. */
const over = (car: VehicleSummary) => (car.model?.trim() ? vehicleLabel({ year: car.year, make: car.make }) : "");
const nameOf = (car: VehicleSummary) => car.model?.trim() || carTitle(car);

/**
 * CarBand — DESIGN.md, "Signature pieces": your cars as a row of soft tabs, on
 * a Ruler. Home's first step (PRD H-15): All parts, each of your cars, then
 * Following. A car is its full name in words, no photo: the year and make over
 * the model. The chosen one is black, and the black piece slides to it on the
 * spring, as in the filters under it (ChosenPiece); the rest are grey. The
 * chosen car's name wraps onto the lines it needs and is never cut: a car is
 * its full name. The others keep to two lines, so one long name does not make
 * the band taller for everyone.
 *
 * The Ruler can be slid (`slide`): the tab it passes is lit as it goes, and
 * the one it is let go on is chosen, so the wall changes once.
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
  // While the ruler is slid, the choice it is passing is the one lit; it is
  // chosen when it is let go, and stays lit until the page has caught up
  // (`from`: what was chosen then; null while it is still held, when an
  // earlier choice arriving does not move the light).
  const [passing, setPassing] = useState<{ over: CarBandChoice; from: CarBandChoice | null } | null>(null);
  if (passing?.from && passing.from !== chosen) setPassing(null);
  const lit = passing && (!passing.from || passing.from === chosen) ? passing.over : chosen;
  const values: CarBandChoice[] = ["all", ...cars.map((car) => `car:${car.slug}` as const), "following"];
  const valueOf = (el: HTMLElement) => values[Array.from(row.current?.querySelectorAll(".carband__who") ?? []).indexOf(el)];
  const onOver = (el: HTMLElement) => setPassing({ over: valueOf(el), from: null });
  const onEnd = (el: HTMLElement | null) => {
    const value = el && valueOf(el);
    setPassing(value && value !== chosen ? { over: value, from: chosen } : null);
    // Always asked: another choice may still be on its way, and the last one wins.
    if (value) onChoose(value);
  };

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
      aria-current={lit === value ? "true" : undefined}
      onClick={inPlace(() => onChoose(value))}
    >
      <span className="carband__name">
        {car && over(car) && <span className="carband__make">{over(car)} </span>}
        <span className={car ? "carband__model" : "carband__word"}>{words}</span>
      </span>
    </Link>
  );

  return (
    <Ruler slide={{ onOver, onEnd }} className={className ? `carband ${className}` : "carband"}>
      <div ref={row} className="carband__in" role="group" aria-label={label} onKeyDown={onKeyDown}>
        <ChosenPiece />
        {choice("all", "All parts")}
        {cars.map((car) => choice(`car:${car.slug}`, nameOf(car), car))}
        {choice("following", "Following")}
      </div>
    </Ruler>
  );
}
