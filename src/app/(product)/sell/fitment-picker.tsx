"use client";

import { useEffect, useId, useState } from "react";

import { CarPicker, type CarChoice } from "@/components/commerce";
import { Button, FieldHint, HiddenField } from "@/components/ui";

/** One car a part fits, as the seller says it, kept in listing_fitments. */
export type FitmentRow = {
  make: string;
  model: string;
  year_start: number | null;
  year_end: number | null;
  /** The row of DRVN's list it is. Neither: the car isn't listed. The
   *  database ties a saved row to the list by its words, so these only say
   *  how the picker draws it. */
  catalog_make_id?: number | null;
  catalog_model_id?: number | null;
};

export const MAX_FITMENT_ROWS = 10;

/** A car in the garage, offered as a row. */
export type SuggestedCar = Pick<FitmentRow, "make" | "model" | "catalog_make_id" | "catalog_model_id"> & { year: number | null; label: string };

type Row = { key: number; car: CarChoice | null; from: number | null; to: number | null };

const choiceOf = ({ make, model, catalog_make_id, catalog_model_id }: Omit<FitmentRow, "year_start" | "year_end">): CarChoice =>
  catalog_make_id && catalog_model_id ? { listed: true, makeId: catalog_make_id, make, modelId: catalog_model_id, model } : { listed: false, make, model };

const whole = (car: CarChoice | null) => Boolean(car?.make.trim() && car.model?.trim());
const sameCar = (car: CarChoice | null, other: { make: string; model: string }) =>
  car?.make.trim().toLowerCase() === other.make.trim().toLowerCase() && car.model?.trim().toLowerCase() === other.model.trim().toLowerCase();

/** The rows as they are posted: the ones that name a whole car. */
function posted(rows: Row[]): FitmentRow[] {
  return rows.flatMap(({ car, from, to }) =>
    whole(car)
      ? [{ make: car!.make.trim(), model: car!.model!.trim(), year_start: from, year_end: to, ...(car!.listed && { catalog_make_id: car!.makeId, catalog_model_id: car!.modelId }) }]
      : [],
  );
}

/**
 * What a part fits: up to ten cars, each chosen with the car picker and given
 * a first and last year. A car DRVN's list doesn't have is typed in, and is
 * still the seller's claim. The rows post as one JSON field the server
 * action reads.
 */
export function FitmentPicker({
  initial,
  suggestion,
  onCountChange,
  onEdit,
}: {
  initial: FitmentRow[];
  /** The car the part came off: offered as one press while no row says it, never added without the press. */
  suggestion?: SuggestedCar | null;
  /** How many rows name a whole car. Told as it draws and whenever that changes. */
  onCountChange?: (count: number) => void;
  /** Told when a row's car or years are changed to something else: the count
   *  stays the same then, and the form still has something to save. */
  onEdit?: () => void;
}) {
  const id = useId();
  const [rows, setRows] = useState<Row[]>(() => initial.map((row, key) => ({ key, car: choiceOf(row), from: row.year_start, to: row.year_end })));
  // The row just added has its list open, with no keyboard raised.
  const [added, setAdded] = useState<number | null>(null);
  const said = posted(rows);

  const count = said.length;
  useEffect(() => {
    onCountChange?.(count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const change = (key: number, next: Partial<Row>) => {
    // An edit is a change to what is posted: a row with no model yet posts
    // nothing, so choosing its make is not one.
    const after = rows.map((each) => (each.key === key ? { ...each, ...next } : each));
    if (JSON.stringify(posted(after)) !== JSON.stringify(posted(rows))) onEdit?.();
    setRows((all) => all.map((each) => (each.key === key ? { ...each, ...next } : each)));
  };
  function add(row: Omit<Row, "key">) {
    const key = Math.max(-1, ...rows.map((each) => each.key)) + 1;
    setRows((all) => [...all, { ...row, key }]);
    setAdded(key);
  }

  return (
    <div className="flex flex-col gap-4">
      <HiddenField name="fitments" value={JSON.stringify(said)} />
      {rows.map((row, index) => (
        <CarPicker
          key={row.key}
          id={`${id}-${row.key}`}
          label={`Car ${index + 1}`}
          layout="row"
          value={row.car}
          onChange={(car) => change(row.key, { car })}
          startOpen={row.key === added}
          year={{ kind: "range", from: row.from, to: row.to, onChange: (from, to) => change(row.key, { from, to }) }}
          unlisted={{ action: "My car isn’t listed", hint: "Buyers see it as you typed it." }}
          hint={row.car?.make && !whole(row.car) ? "It needs its model too, or it isn’t saved." : undefined}
          onRemove={() => setRows((all) => all.filter((each) => each.key !== row.key))}
        />
      ))}

      {rows.length < MAX_FITMENT_ROWS && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => add({ car: null, from: null, to: null })}>+ Add a car it fits</Button>
          {/* Said as the car it adds, so it can't be mistaken for a row already there. */}
          {suggestion && !rows.some((row) => sameCar(row.car, suggestion)) && (
            <Button onClick={() => add({ car: choiceOf(suggestion), from: suggestion.year, to: suggestion.year })}>+ Add the {suggestion.label}</Button>
          )}
        </div>
      )}
      <FieldHint className="!mt-0">
        Leave the years blank if it fits every year. Buyers who own one of these cars see that it fits, always as your word. Name each car by itself: a part for a Focus isn&rsquo;t shown as fitting a Focus RS.
      </FieldHint>
    </div>
  );
}
