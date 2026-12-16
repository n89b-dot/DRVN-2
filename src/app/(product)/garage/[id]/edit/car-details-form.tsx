"use client";

import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";

import {
  Block,
  Button,
  FieldError,
  FieldHint,
  FieldSuccess,
  FormField,
  HiddenField,
  PlainInput,
  SectionLabel,
  TextArea,
  TextField,
  TileHead,
} from "@/components/ui";
import type { Car } from "@/lib/database.types";

import { updateCar, type ActionState } from "../../actions";
import { MainCarToggle } from "./main-car-toggle";
import { useUnsavedGuard } from "./use-unsaved";

export function CarDetailsForm({ car, isMain }: { car: Car; isMain: boolean }) {
  const [state, setState] = useState<ActionState>({});
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const revision = useRef(0);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  // A transition, so a redirect the action already followed — the sign-in
  // redirect when the session has ended, for one — lands in Next's redirect
  // boundary instead of being followed a second time.
  const [, startTransition] = useTransition();

  return (
    <Block as="section">
      <TileHead label="Details — shown on the build page" />
      <form className="flex flex-col gap-4" onChange={() => { revision.current += 1; setDirty(true); }} onSubmit={(event) => {
        event.preventDefault();
        if (submitting.current) return;
        const data = new FormData(event.currentTarget);
        const submittedRevision = revision.current;
        submitting.current = true;
        setPending(true);
        setState({});
        startTransition(async () => {
          try {
            const result = await updateCar({}, data);
            setState(result);
            if (result.ok && revision.current === submittedRevision) setDirty(false);
          } catch (error) {
            unstable_rethrow(error);
            setState({ error: "Couldn’t confirm the save. Your changes are still here; try again." });
          } finally {
            submitting.current = false;
            setPending(false);
          }
        });
      }}>
        <HiddenField name="id" value={car.id} />
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField
            id="car-year"
            label="Year"
            name="year"
            defaultValue={car.year ?? ""}
            inputMode="numeric"
            className="max-w-none"
            fieldClassName="!mb-0"
          />
          <TextField
            id="car-make"
            label="Make"
            name="make"
            defaultValue={car.make}
            required
            maxLength={120}
            className="max-w-none"
            fieldClassName="!mb-0"
          />
          <TextField
            id="car-model"
            label="Model"
            name="model"
            defaultValue={car.model ?? ""}
            className="max-w-none"
            fieldClassName="!mb-0"
          />
        </div>
        {/* Left manual: TextField renders a single hint slot, and this field
            carries two — the decode explainer plus the conditional "✓ Decoded"
            line. */}
        <FormField id="car-vin" label="VIN" optional className="!mb-0">
          <PlainInput id="car-vin" name="vin" aria-describedby={car.vin_decoded_at ? "car-vin-hint car-vin-decoded" : "car-vin-hint"} defaultValue={car.vin ?? ""} maxLength={17} placeholder="17 characters, on the windshield or door jamb" autoCapitalize="characters" spellCheck={false} className="max-w-none font-mono uppercase" />
          <FieldHint as="span" id="car-vin-hint">
            It verifies the fields above. We decode it once (via the US NHTSA database) to fill and verify year, make, model,
            trim and engine — that&apos;s what &quot;fits your car&quot; checks against. Never shown
            publicly.
          </FieldHint>
          {car.vin_decoded_at && (
            <FieldHint as="span" id="car-vin-decoded">
              ✓ Decoded{car.trim ? ` — ${car.trim}` : ""}
              {car.engine ? ` · ${car.engine}` : ""}
              {car.drivetrain ? ` · ${car.drivetrain}` : ""}
            </FieldHint>
          )}
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            id="car-color"
            label="Color"
            name="color"
            defaultValue={car.color ?? ""}
            className="max-w-none"
            fieldClassName="!mb-0"
          />
          <TextField
            id="car-tags"
            label="Tags — comma separated"
            name="tags"
            defaultValue={car.tags.join(", ")}
            placeholder="Bagged, FBO, Show car"
            className="max-w-none"
            fieldClassName="!mb-0"
          />
        </div>
        <TextArea
          id="car-about"
          label="About"
          name="about"
          defaultValue={car.about ?? ""}
          rows={4}
          placeholder="What's the story with this car?"
          fieldClassName="!mb-0"
        />
        <label className="flex items-center gap-2 font-mono text-label uppercase tracking-[0.1em] text-dim">
          <PlainInput type="checkbox" name="is_public" defaultChecked={car.is_public} />
          Public sheet — anyone can read it
        </label>
        {/* Saves on its own, not with the form: it is a garage-wide answer
            about this car, not one of the car's own fields, and batching it
            into "Save changes" would make unsetting it feel like a rollback. */}
        <MainCarToggle carId={car.id} isMain={isMain} />
        {state.error && (
          <FieldError aria-live="polite">
            {state.error}
          </FieldError>
        )}
        {!dirty && !pending && !state.error && state.ok && (
          <FieldSuccess role="status" aria-live="polite" className="!block">
            {state.ok}
          </FieldSuccess>
        )}
        <div className="flex items-center justify-end gap-4">
          {dirty && !pending && (
            <SectionLabel role="status">
              Unsaved changes
            </SectionLabel>
          )}
          <Button type="submit" variant="live" loading={pending} pendingLabel="Saving…">
            Save changes
          </Button>
        </div>
      </form>
    </Block>
  );
}
