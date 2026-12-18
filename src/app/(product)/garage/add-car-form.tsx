"use client";

import { useActionState, useState } from "react";

import {
  Button,
  Dialog,
  DialogActions,
  DialogPanel,
  DialogTitle,
  FieldError,
  FieldHint,
  Icon,
  TextLink,
} from "@/components/ui";
import { CarIdentityFields, type CarIdentityMode } from "@/features/garage/car-identity-fields";

import { createCar, type ActionState } from "./actions";

/**
 * Add Car (brief §E). The primary path is choosing the vehicle — year, then a
 * searchable make, then a searchable model from the DRVN catalog — so a new
 * car lands as a recognized vehicle instead of invented strings. "Enter VIN
 * instead" is the shortcut; "Enter it manually" is the always-available
 * fallback for kit/import/gray-market cars. There is no name to give: the
 * car is called what it is, so every mode ends with at least a make.
 */
export function AddCarForm({ quiet = false }: { quiet?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<CarIdentityMode>("picker");
  const [canSubmit, setCanSubmit] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(createCar, {});

  const manualLink = (
    <TextLink onClick={() => setMode("manual")}>
      Can&rsquo;t find your vehicle? Enter it manually
    </TextLink>
  );

  return (
    <>
      <Button variant={quiet ? "ghost" : "live"} onClick={() => setOpen(true)}>
        <Icon name="plus" className="h-4 w-4" />
        Add a car
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)} label="Add a car" align="center">
        <DialogPanel className="text-left">
          <DialogTitle>Add a car</DialogTitle>
          <FieldHint className="mt-1">
            {mode === "picker" && "Find the actual vehicle — photos and mods come next."}
            {mode === "vin" && "Your VIN stays private. Decoding it identifies the car."}
            {mode === "manual" &&
              "Type it your way — kit cars, imports and one-offs are welcome here."}
          </FieldHint>

          <form action={action} className="mt-4">
            <CarIdentityFields mode={mode} onModeChange={setMode} load={open} onCanSubmit={setCanSubmit} />

            {state.error && (
              <FieldError aria-live="polite">
                {state.error}
              </FieldError>
            )}

            <DialogActions>
              <Button
                type="submit"
                variant="live"
                className="flex-1"
                loading={pending}
                pendingLabel="Adding…"
                disabled={!canSubmit}
              >
                Add to Garage
              </Button>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </DialogActions>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="flex flex-wrap gap-3">
                {mode !== "picker" && (
                  <TextLink onClick={() => setMode("picker")}>
                    Choose the vehicle instead
                  </TextLink>
                )}
                {mode !== "vin" && (
                  <TextLink onClick={() => setMode("vin")}>
                    Enter VIN instead
                  </TextLink>
                )}
                {mode !== "manual" ? manualLink : null}
              </span>
              <span className="text-label text-ink-3">
                Vehicle data:{" "}
                <TextLink tone="inline" href="https://vehiclesdb.com" external>
                  VehiclesDB
                </TextLink>{" "}
                · NHTSA
              </span>
            </div>
          </form>
        </DialogPanel>
      </Dialog>
    </>
  );
}
