"use client";

import { useActionState } from "react";

import { ActionFooter, Button, FieldError, TextField } from "@/components/ui";

import { updateOfferFloor, type SettingState } from "./settings-actions";

/** P-9: the lowest offer the sell form suggests for a new listing. */
export function OfferFloorForm({ pct }: { pct: number | null }) {
  const [state, action, pending] = useActionState<SettingState, FormData>(updateOfferFloor, {});
  return (
    <form action={action} className="grid gap-1">
      <TextField
        id="settings-offer_floor"
        name="default_offer_floor_pct"
        label="Lowest offer, as a percent of the asking price"
        optional
        type="number"
        min={10}
        max={100}
        inputMode="numeric"
        defaultValue={pct == null ? "" : String(pct)}
        placeholder="e.g. 80"
        hint="Fills in the sell form for a new part. Never changes a part that's already for sale."
      />
      {state.error && <FieldError aria-live="polite">{state.error}</FieldError>}
      <ActionFooter status={state.ok && !pending ? { kind: "ok", message: state.ok } : null}>
        <Button type="submit" variant="live" loading={pending} pendingLabel="Saving…">
          Save
        </Button>
      </ActionFooter>
    </form>
  );
}
