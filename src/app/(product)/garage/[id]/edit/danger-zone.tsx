"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { ConfirmDialog, SectionLabel } from "@/components/ui";

import { deleteCar, type ActionState } from "../../actions";

export function DangerZone({ carId, carTitle }: { carId: string; carTitle: string }) {
  const router = useRouter();
  const submitting = useRef(false);
  const [state, setState] = useState<ActionState>({});
  const [pending, setPending] = useState(false);
  // A transition, so a redirect the action already followed — the sign-in
  // redirect when the session has ended, for one — lands in Next's redirect
  // boundary instead of being followed a second time.
  const [, startTransition] = useTransition();

  function submit(data: FormData) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setState({});
    startTransition(async () => {
      try {
        const result = await deleteCar({}, data);
        setState(result);
        if (result.href) router.push(result.href);
      } catch (error) {
        unstable_rethrow(error);
        setState({ error: "Couldn’t confirm the deletion. Try again to check the same car." });
      } finally {
        submitting.current = false;
        setPending(false);
      }
    });
  }

  return (
    <section className="undrawn !place-items-start text-left">
      <SectionLabel variant="attention">Delete this car — irreversible</SectionLabel>
      <p className="!m-0 max-w-[62ch]">
        Removes the car, its build page, photos, mods and updates. Parts you&apos;ve already sold
        keep their record. This cannot be undone.
      </p>
      <ConfirmDialog
        title={`Delete this ${carTitle}?`}
        destructive
        consequences={[
          "Removes the car, its build page, mods and updates permanently",
          "Its photos are then deleted from DRVN's storage, except any a buyer's order keeps as its record",
          "Parts you've already sold keep their listing record",
          "This cannot be undone",
        ]}
        confirmLabel={pending ? "Deleting…" : "Delete this car"}
        onSubmit={submit}
        hidden={{ id: carId }}
        pending={pending}
        error={state.error}
        // The purpose-built destructive trigger (red outline, transparent
        // ground), and a typed gate for the irreversible tier.
        triggerClassName="btn btn--destructive"
        confirmText={carTitle}
      >
        {pending ? "Deleting…" : "Delete this car"}
      </ConfirmDialog>
    </section>
  );
}
