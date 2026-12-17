"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { unstable_rethrow } from "next/navigation";

import {
  Block,
  FieldHint,
  FormField,
  HiddenField,
  PlainInput,
  SwitchRow,
  TextArea,
  TextField,
  TileHead,
} from "@/components/ui";
import type { Car } from "@/lib/database.types";
import { useHydrated } from "@/lib/hooks/useHydrated";

import { setMainCar, updateCar } from "../../actions";
import type { DetailsHalf } from "./car-save";

/** What the page's one Save asks of the details. */
export type DetailsHandle = { save(): Promise<DetailsHalf> };

/**
 * The car's details, the Public switch and My main car (7.2c). There is no
 * button here: the page's one Save changes saves them with what's on the
 * car. `onDirty` says whether anything differs from the last save.
 *
 * While DRVN holds the car (N53) the Public switch is drawn off and can't be
 * moved, and the stored answer is sent unchanged, so it is still what it was
 * when the hold lifts.
 */
export function CarDetailsForm({
  car,
  isMain,
  held = false,
  handle,
  onDirty,
}: {
  car: Car;
  isMain: boolean;
  held?: boolean;
  handle: Ref<DetailsHandle>;
  onDirty: (dirty: boolean) => void;
}) {
  const ready = useHydrated();
  const form = useRef<HTMLFormElement | null>(null);
  const revision = useRef(0);
  const [main, setMain] = useState(isMain);
  const savedMain = useRef(isMain);

  useImperativeHandle(handle, () => ({
    async save(): Promise<DetailsHalf> {
      if (!form.current) return null;
      const data = new FormData(form.current);
      const submitted = revision.current;
      let result: Awaited<ReturnType<typeof updateCar>>;
      try {
        result = await updateCar({}, data);
      } catch (error) {
        unstable_rethrow(error);
        // The answer was lost: the details may have saved.
        return { error: "lost", unsure: true };
      }
      if (result.error) return { error: result.error };
      const ok = result.ok && result.ok !== "Changes saved." ? result.ok : "Saved.";
      // The details are saved; My main car is its own answer from here.
      if (main !== savedMain.current) {
        const choice = new FormData();
        if (main) choice.set("car_id", car.id);
        try {
          const chosen = await setMainCar({}, choice);
          if (chosen?.error) return { ok, main: { error: chosen.error } };
        } catch (error) {
          unstable_rethrow(error);
          return { ok, main: { error: "lost", unsure: true } };
        }
        savedMain.current = main;
      }
      if (revision.current === submitted) onDirty(false);
      return { ok };
    },
  }));

  return (
    <Block as="section" aria-label="Details">
      <TileHead as="h2" label="Details" />
      <form
        ref={form}
        id="car-details"
        className="flex flex-col gap-4"
        onChange={() => {
          revision.current += 1;
          onDirty(true);
        }}
        onSubmit={(event) => event.preventDefault()}
      >
        <fieldset disabled={!ready} className="contents">
          <HiddenField name="id" value={car.id} />
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField id="car-year" label="Year" name="year" defaultValue={car.year ?? ""} inputMode="numeric" className="max-w-none" fieldClassName="!mb-0" />
            <TextField id="car-make" label="Make" name="make" defaultValue={car.make} required maxLength={120} className="max-w-none" fieldClassName="!mb-0" />
            <TextField id="car-model" label="Model" name="model" defaultValue={car.model ?? ""} className="max-w-none" fieldClassName="!mb-0" />
          </div>
          {/* Left manual: TextField has one hint slot, and this field carries
              two, the hint and the "Read" line once it has been read. */}
          <FormField id="car-vin" label="VIN" optional className="!mb-0">
            <PlainInput
              id="car-vin"
              name="vin"
              aria-describedby={car.vin_decoded_at ? "car-vin-hint car-vin-decoded" : "car-vin-hint"}
              defaultValue={car.vin ?? ""}
              maxLength={17}
              placeholder="17 characters, on the windshield or door jamb"
              autoCapitalize="characters"
              spellCheck={false}
              className="max-w-none font-mono uppercase placeholder:normal-case"
            />
            <FieldHint as="span" id="car-vin-hint">
              Optional, never shown. Checked once with the US NHTSA database to fill and check the year, make and model,
              which is what &ldquo;fits your car&rdquo; goes by.
            </FieldHint>
            {car.vin_decoded_at && (
              <FieldHint as="span" id="car-vin-decoded">
                Checked{car.trim ? `: ${car.trim}` : ""}
                {car.engine ? ` · ${car.engine}` : ""}
                {car.drivetrain ? ` · ${car.drivetrain}` : ""}
              </FieldHint>
            )}
          </FormField>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <TextField id="car-color" label="Colour" name="color" defaultValue={car.color ?? ""} className="max-w-none" fieldClassName="!mb-0" />
            <TextField
              id="car-tags"
              label="Tags"
              name="tags"
              defaultValue={car.tags.join(", ")}
              placeholder="Bagged, FBO, Show car"
              hint="Commas between them."
              className="max-w-none"
              fieldClassName="!mb-0"
            />
          </div>
          <TextArea id="car-about" label="About" name="about" defaultValue={car.about ?? ""} rows={4} placeholder="What's the story with this car?" fieldClassName="!mb-0" />
          {held ? (
            <>
              {car.is_public && <HiddenField name="is_public" value="on" />}
              <SwitchRow label="Public" hint="Off while DRVN has hidden this car." checked={false} disabled readOnly />
            </>
          ) : (
            <SwitchRow label="Public" hint="Anyone can see its page. Off, only you can." name="is_public" defaultChecked={car.is_public} />
          )}
          <SwitchRow
            label="My main car"
            hint="It leads your profile, your garage and car lists."
            checked={main}
            onChange={(event) => setMain(event.target.checked)}
          />
        </fieldset>
      </form>
    </Block>
  );
}
