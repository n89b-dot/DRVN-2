"use client";

import { useId, useState, useTransition, type ReactNode } from "react";

import { readVin } from "@/app/(product)/garage/actions";
import { CarPicker, type CarChoice } from "@/components/commerce";
import { Button, FormField, HiddenField, PlainInput, TextLink, fieldDescribedBy } from "@/components/ui";

/** A car's own words and ids, as it is stored. */
export type StoredCar = { make: string; model: string | null; year: number | null; catalog_make_id: number | null; catalog_model_id: number | null };

const choiceOf = (car: StoredCar): CarChoice =>
  car.catalog_make_id && car.catalog_model_id
    ? { listed: true, makeId: car.catalog_make_id, make: car.make, modelId: car.catalog_model_id, model: car.model }
    : { listed: false, make: car.make, model: car.model ?? "" };

/** Enough to save: a listed make and model, or at least a typed make. */
const enough = (car: CarChoice | null) => (car?.listed ? car.modelId !== null : Boolean(car?.make.trim()));

/**
 * Which car this is, for a car in the Garage: the car picker with its year,
 * and the VIN as a shortcut that fills it in. Shared by Add a car, sign-up's
 * car step and a car's Manage page, which all post the same fields
 * (`readCarIdentity`). The form, its button and its errors are the caller's.
 */
export function CarIdentityFields({
  car: stored,
  vin: storedVin,
  startOpen = false,
  vinNote,
  onChange,
  onReady,
}: {
  /** The car as it is stored, when one is being changed. */
  car?: StoredCar;
  /** The stored VIN. Given (null too), its field is on the page from the start; left out, behind "Use the VIN". */
  vin?: string | null;
  startOpen?: boolean;
  /** What the stored VIN was read as. */
  vinNote?: ReactNode;
  /** Something here changed. */
  onChange?: () => void;
  /** Whether what is chosen is enough to save. */
  onReady?: (ready: boolean) => void;
}) {
  const id = useId();
  const [car, setCar] = useState<CarChoice | null>(stored ? choiceOf(stored) : null);
  const [year, setYear] = useState<number | null>(stored?.year ?? null);
  const [vin, setVin] = useState(storedVin ?? "");
  const [vinOpen, setVinOpen] = useState(storedVin !== undefined);
  const [said, setSaid] = useState<{ error?: string; ok?: string } | null>(null);
  const [reading, startReading] = useTransition();

  function choose(next: CarChoice | null) {
    setCar(next);
    onChange?.();
    onReady?.(enough(next));
  }

  function fill() {
    if (reading || !vin.trim()) return;
    setSaid(null);
    startReading(async () => {
      let answer: Awaited<ReturnType<typeof readVin>>;
      try {
        answer = await readVin(vin);
      } catch {
        answer = { error: "The VIN couldn't be read just now. Choose the car instead." };
      }
      if ("error" in answer) return setSaid({ error: answer.error });
      choose(answer.car);
      if (answer.year) setYear(answer.year);
      setSaid({ ok: answer.said });
    });
  }

  const vinId = `${id}-vin`;
  const vinSays = {
    hint: "On the windshield or door jamb. Never shown to anyone. Looked up in the US NHTSA database.",
    error: said?.error,
    status: said?.ok ?? vinNote ?? "",
  };

  return (
    // The picker says what changed; words typed to search it are not a change.
    <div className="grid gap-4" onChange={(event) => event.stopPropagation()}>
      <HiddenField name="catalog_make_id" value={car?.listed ? car.makeId : ""} />
      <HiddenField name="catalog_model_id" value={car?.listed ? (car.modelId ?? "") : ""} />
      <HiddenField name="make" value={car?.make ?? ""} />
      <HiddenField name="model" value={car?.model ?? ""} />
      <CarPicker
        id={`${id}-car`}
        value={car}
        onChange={choose}
        startOpen={startOpen}
        unlisted={{ action: "My car isn’t listed", hint: "DRVN looks at every car typed here and may add it. Until then no part is matched to it." }}
        year={{
          kind: "one",
          name: "year",
          value: year,
          onChange: (next) => {
            setYear(next);
            onChange?.();
          },
        }}
      />
      {vinOpen ? (
        <FormField
          id={vinId}
          label="VIN"
          optional
          className="!mb-0"
          {...vinSays}
        >
          <div className="flex items-start gap-2">
            <PlainInput
              id={vinId}
              name="vin"
              value={vin}
              maxLength={17}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="17 characters"
              aria-describedby={fieldDescribedBy(vinId, vinSays)}
              aria-invalid={said?.error ? true : undefined}
              className="w-full max-w-none min-w-0 flex-1 uppercase placeholder:normal-case"
              onChange={(event) => {
                setVin(event.target.value);
                setSaid(null);
                onChange?.();
              }}
              onKeyDown={(event) => {
                // Enter reads the VIN; it doesn't save a form still missing its car.
                if (event.key !== "Enter") return;
                event.preventDefault();
                fill();
              }}
            />
            <Button type="button" variant="ghost" loading={reading} pendingLabel="Reading…" disabled={!vin.trim()} onClick={fill}>
              Fill in the car
            </Button>
          </div>
        </FormField>
      ) : (
        <p className="text-small">
          <TextLink onClick={() => setVinOpen(true)}>Use the VIN instead</TextLink>
        </p>
      )}
    </div>
  );
}
