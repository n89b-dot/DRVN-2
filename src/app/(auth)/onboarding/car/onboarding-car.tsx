"use client";

import { useActionState, useState } from "react";

import { AuthHead, Button, ButtonLink, FieldError, HiddenField, useFieldErrors } from "@/components/ui";
import { CarIdentityFields } from "@/features/garage/car-identity-fields";

import { createCar, type ActionState } from "@/app/(product)/garage/actions";

/**
 * "What do you drive?" (7.2). Black "Add my car"; white "Skip, just
 * browsing", or "Skip for now" when the member was headed somewhere, where
 * both go on to (ruling 2).
 */
export function OnboardingCar({ next }: { next?: string }) {
  const [ready, setReady] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(createCar, {});
  // A year the picker refuses is said on its own line, not in a bubble.
  const { form } = useFieldErrors();

  return (
    <>
      <AuthHead
        step="2 of 2"
        title={<><strong>What do</strong> you drive?</>}
        lede="DRVN shows you the parts listed for it. Photos and what's on it can come later."
      />
      <form action={action} {...form} className="grid gap-4">
        {next && <HiddenField name="next" value={next} />}
        <CarIdentityFields startOpen onReady={setReady} />
        {state.error && <FieldError aria-live="polite">{state.error}</FieldError>}
        <Button type="submit" variant="live" loading={pending} pendingLabel="Adding…" disabled={!ready}>
          Add my car
        </Button>
        <ButtonLink href={next ?? "/home"}>{next ? "Skip for now" : "Skip, just browsing"}</ButtonLink>
      </form>
    </>
  );
}
