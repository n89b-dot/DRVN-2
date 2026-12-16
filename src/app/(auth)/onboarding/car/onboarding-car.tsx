"use client";

import { useActionState, useState } from "react";

import { AuthHead, Button, ButtonLink, FieldError, FieldHint, HiddenField, TextLink } from "@/components/ui";
import { CarIdentityFields, type CarIdentityMode } from "@/features/garage/car-identity-fields";

import { createCar, type ActionState } from "@/app/(product)/garage/actions";

/**
 * "What do you drive?" (7.2). Black "Add my car"; white "Skip, just
 * browsing", or "Skip for now" when the member was headed somewhere, where
 * both go on to (ruling 2).
 */
export function OnboardingCar({ next }: { next?: string }) {
  const [mode, setMode] = useState<CarIdentityMode>("picker");
  const [canSubmit, setCanSubmit] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(createCar, {});

  return (
    <>
      <AuthHead
        step="2 of 2"
        title={<><strong>What do</strong> you drive?</>}
        lede="DRVN shows you the parts listed for it. Photos and what's on it can come later."
      />
      <form action={action} className="grid gap-4">
        {next && <HiddenField name="next" value={next} />}
        <CarIdentityFields mode={mode} onModeChange={setMode} onCanSubmit={setCanSubmit} />
        {state.error && <FieldError aria-live="polite">{state.error}</FieldError>}
        <Button type="submit" variant="live" loading={pending} pendingLabel="Adding…" disabled={!canSubmit}>
          Add my car
        </Button>
        <ButtonLink href={next ?? "/home"}>{next ? "Skip for now" : "Skip, just browsing"}</ButtonLink>
        <FieldHint>
          {mode === "picker" ? (
            <>
              No year, make or model that fits? <TextLink onClick={() => setMode("manual")}>Type it in</TextLink> or{" "}
              <TextLink onClick={() => setMode("vin")}>use the VIN</TextLink>.
            </>
          ) : (
            <TextLink onClick={() => setMode("picker")}>Choose it from the list instead</TextLink>
          )}
        </FieldHint>
      </form>
    </>
  );
}
