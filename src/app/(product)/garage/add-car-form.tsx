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
  useFieldErrors,
} from "@/components/ui";
import { CarIdentityFields } from "@/features/garage/car-identity-fields";

import { createCar, type ActionState } from "./actions";

/**
 * Add a car: the car picker, open from the start, with its year; the VIN as a
 * shortcut that fills it in; and "My car isn't listed" for a car DRVN's list
 * doesn't have. There is no name to give: the car is called what it is.
 */
export function AddCarForm({ quiet = false }: { quiet?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(createCar, {});
  // A year the picker refuses is said on its own line, not in a bubble.
  const { form } = useFieldErrors();

  return (
    <>
      <Button variant={quiet ? "ghost" : "live"} onClick={() => setOpen(true)}>
        <Icon name="plus" className="h-4 w-4" />
        Add a car
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)} label="Add a car">
        <DialogPanel className="text-left">
          <DialogTitle>Add a car</DialogTitle>
          <FieldHint className="mt-1">Photos and what&rsquo;s on it come next.</FieldHint>

          <form action={action} {...form} className="mt-4">
            <CarIdentityFields startOpen onReady={setReady} />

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
                disabled={!ready}
              >
                Add to Garage
              </Button>
            </DialogActions>

            <p className="mt-3 text-label text-ink-3">
              Vehicle data:{" "}
              <TextLink tone="inline" href="https://vehiclesdb.com" external>
                VehiclesDB
              </TextLink>{" "}
              · NHTSA
            </p>
          </form>
        </DialogPanel>
      </Dialog>
    </>
  );
}
