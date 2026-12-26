"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { ChosenPiece, Media, Ruler } from "@/components/ui";
import type { VehicleSummary } from "@/components/ui/vehicle-card";
import { lessMovement } from "@/lib/motion/less-movement";
import { inPlace } from "@/lib/plain-click";
import { carTitle, vehicleLabel } from "@/lib/vehicles/label";

/** Whose parts a wall shows: everyone's, one of your cars, or sellers you follow. */
export type CarBandChoice = "all" | "following" | `car:${string}`;

/** The small line: the year and make, when there is a model to stand under them. */
const over = (car: VehicleSummary) => (car.model?.trim() ? vehicleLabel({ year: car.year, make: car.make }) : "");
const nameOf = (car: VehicleSummary) => car.model?.trim() || carTitle(car);

/**
 * CarBand — DESIGN.md, "Signature pieces": whose parts Home shows (PRD H-15).
 * All parts, My cars and Following share one grey pill on a Ruler, and the
 * member's cars open in a row under it while My cars is chosen, each its own
 * photo and its full name on two lines, the year and make over the model. The
 * black piece slides to the chosen tab and to the chosen car (ChosenPiece).
 *
 * My cars goes straight to a car: the one last looked at while this band has
 * been on the page, or the first. With one car it says My car; with none it
 * is not there. The ruler can be slid from tab to tab: the one it passes is
 * lit, the one it is let go on is chosen. Every choice is a link to its own
 * address, so a tap before the page's script is ready still lands. The cars'
 * row, closed, is out of reach of a finger, the keyboard and a screen reader.
 *
 * The chosen car's name wraps onto the lines it needs and is never cut; the
 * others keep to two lines, so one long name does not make the row taller.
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
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const open = chosen.startsWith("car:");
  // The car My cars goes to: the one last looked at, or the first.
  const [last, setLast] = useState<CarBandChoice | null>(open ? chosen : null);
  if (open && last !== chosen) setLast(chosen);
  const kept = cars.some((car) => `car:${car.slug}` === last) ? last : null;
  const mine = kept ?? (cars[0] ? (`car:${cars[0].slug}` as const) : null);

  // While the ruler is slid, the tab it passes is the one lit; it is chosen
  // when it is let go, and stays lit until the page has caught up.
  const [passing, setPassing] = useState<{ over: number; from: CarBandChoice | null } | null>(null);
  if (passing?.from && passing.from !== chosen) setPassing(null);
  const tabs: CarBandChoice[] = ["all", ...(mine ? [open ? chosen : mine] : []), "following"];
  const lit = passing && (!passing.from || passing.from === chosen) ? passing.over : tabs.indexOf(chosen);
  const tabOf = (el: HTMLElement) => Array.from(box.current?.querySelectorAll(".carband__tab") ?? []).indexOf(el);
  const onOver = (el: HTMLElement) => setPassing({ over: tabOf(el), from: null });
  const onEnd = (el: HTMLElement | null) => {
    const value = el && tabs[tabOf(el)];
    setPassing(value && value !== chosen ? { over: tabOf(el), from: chosen } : null);
    // Always asked: another choice may still be on its way, and the last one wins.
    if (value) onChoose(value);
  };

  // The chosen car is brought to the middle of its row; the page never moves.
  const drawn = useRef(false);
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-current="true"]');
    const behavior = drawn.current && open && !lessMovement() ? "smooth" : "instant";
    drawn.current = true;
    if (el && on && el.scrollWidth > el.clientWidth) el.scrollTo({ left: on.offsetLeft + on.offsetWidth / 2 - el.clientWidth / 2, behavior });
  }, [mine, open]);

  // Left and Right move between choices, as along a dial; Tab still reaches each.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const choices = Array.from(box.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []).filter((a) => !a.closest("[inert]"));
    const at = choices.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    const next = choices[at + (event.key === "ArrowRight" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  const link = (value: CarBandChoice, on: boolean) => ({
    href: hrefFor(value),
    prefetch: false,
    draggable: false,
    "aria-current": on ? ("true" as const) : undefined,
    onClick: inPlace(() => onChoose(value)),
  });

  return (
    <div ref={box} className={className ? `carband ${className}` : "carband"} role="group" aria-label={label} onKeyDown={onKeyDown}>
      <Ruler slide={{ onOver, onEnd }} className="carband__ruler">
        <div className="carband__tabs">
          <ChosenPiece />
          {tabs.map((value, i) => (
            <Link key={i === 0 ? "all" : value === "following" ? value : "mine"} className="carband__tab" {...link(value, lit === i)}>
              {i === 0 ? "All parts" : value === "following" ? "Following" : cars.length === 1 ? "My car" : "My cars"}
            </Link>
          ))}
        </div>
      </Ruler>
      {mine && (
        <div className="carband__fold" data-open={open || undefined} inert={!open}>
          <div className="carband__clip">
            <div ref={row} className="carband__cars">
              <ChosenPiece />
              {cars.map((car) => {
                const value = `car:${car.slug}` as const;
                return (
                  <Link key={value} className="carband__who" {...link(value, mine === value)}>
                    <Media src={car.cover_image_url ?? undefined} alt="" sizes="(min-width: 768px) 84px, 72px" fallback="car" focal={car.cover_focal} className="carband__img" />
                    <span className="carband__name">
                      {over(car) && <span className="carband__make">{over(car)} </span>}
                      <span className="carband__model">{nameOf(car)}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
