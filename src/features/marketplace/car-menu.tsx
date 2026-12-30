"use client";

import { useState, type ReactNode } from "react";

import { Button, Icon, Media, Pressable, TextLink, useFieldErrors } from "@/components/ui";
import { cx } from "@/lib/format";
import type { ListingFilters } from "@/lib/marketplace/state";

import { carWords, type GarageChoice, type PickedCar } from "./shop-car";
import { VehicleFilterField } from "./vehicle-filter-field";

function CarRow({ picture, small, big, chosen, expanded, onPress }: {
  picture: ReactNode;
  small?: string;
  big: string;
  chosen: boolean;
  /** For the row that opens the picker. */
  expanded?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      className={cx("carrow", chosen && "is-on")}
      aria-pressed={expanded === undefined ? chosen : undefined}
      aria-expanded={expanded}
      onClick={onPress}
    >
      <span className="carrow__pic" aria-hidden="true">{picture}</span>
      <span className="min-w-0">
        {small && <span className="carrow__small">{small} </span>}
        <span className="carrow__big">{big}</span>
      </span>
      {chosen && <Icon name="check" className="h-5 w-5 justify-self-center" />}
    </Pressable>
  );
}

/**
 * Which car to see parts for: every part, one of the member's own cars, all
 * of them, or any other car through the site's one car picker. It opens from
 * the car's pill and from the front's car card; one press is the answer.
 *
 * M-1: the member's cars are offered, never applied.
 */
export function CarMenu({
  shown,
  garage,
  owned,
  picked,
  signedIn,
  phone,
  onChoose,
}: {
  shown: ListingFilters;
  /** The member's cars that are in the catalogue: one of these can be chosen. */
  garage: readonly GarageChoice[];
  /** Every car in the garage. "All my cars" matches the ones not in the
   *  catalogue too, by the make and model written for them. */
  owned: number;
  picked: PickedCar | null;
  signedIn: boolean;
  /** In the phone's sheet. */
  phone: boolean;
  onChoose: (car: ListingFilters) => void;
}) {
  const mine = garage.find((car) => car.vehicle === shown.vehicle && car.vyear === (shown.vyear ?? ""));
  // Another car than theirs is in use: its name is the last row's.
  const other = shown.vehicle && !mine ? picked : null;
  const empty = garage.length === 0;
  const [picking, setPicking] = useState(empty || Boolean(other));
  const fields = useFieldErrors();
  const one = (vehicle?: string, vyear?: string) => onChoose({ vehicle, vyear: vyear || undefined, fit: undefined });
  const model = other?.model ?? null;
  return (
    <div className="carrows">
      <CarRow picture={<Icon name="grid" />} big="Any car" chosen={!shown.vehicle && !shown.fit} onPress={() => one()} />
      {garage.map((car) => {
        const { small, big } = carWords(car);
        return (
          <CarRow
            key={car.id}
            picture={<Media src={car.photo ?? undefined} alt="" className="h-full w-full" sizes="72px" fallback="car" focal={car.focal} />}
            small={small}
            big={big}
            chosen={car === mine}
            onPress={() => one(car.vehicle, car.vyear)}
          />
        );
      })}
      {owned > 1 && (
        <CarRow picture={<Icon name="garage" />} big="All my cars" chosen={shown.fit === "1"} onPress={() => onChoose({ vehicle: undefined, vyear: undefined, fit: "1" })} />
      )}
      {(!empty || other) && (
        <CarRow
          picture={<Icon name="plus" />}
          big={other ? carWords({ ...other, vyear: shown.vyear }).name : "Another car"}
          chosen={Boolean(other)}
          expanded={picking}
          onPress={() => setPicking((open) => !open)}
        />
      )}
      {picking && (
        <form
          className="carrow__other"
          {...fields.form}
          onSubmit={(event) => {
            event.preventDefault();
            // A year the picker refuses is said on its own line, not in a bubble.
            if (fields.refuses(event)) return;
            const data = new FormData(event.currentTarget);
            const vehicle = String(data.get("vehicle") ?? "");
            if (vehicle) one(vehicle, String(data.get("vyear") ?? ""));
            else event.currentTarget.querySelector<HTMLInputElement>(".carpick input")?.focus();
          }}
        >
          <VehicleFilterField
            initial={other ? { makeId: Number(other.vehicle.split("-")[0]), modelId: Number(other.vehicle.split("-")[1]) || null, make: other.make, model } : null}
            initialYear={other ? shown.vyear : undefined}
            askYear
            startOpen={empty && phone && !other}
          />
          <Button type="submit" variant="live">Use this car</Button>
          <p className="text-small text-ink-3">Seller-stated matches and parts from similar builds. Always confirm compatibility before buying.</p>
          {empty && (
            <p className="text-small text-ink-3">
              <TextLink href={signedIn ? "/garage" : "/signup?next=%2Fgarage"}>Add your car to your Garage</TextLink> and it is here every time.
            </p>
          )}
        </form>
      )}
    </div>
  );
}
