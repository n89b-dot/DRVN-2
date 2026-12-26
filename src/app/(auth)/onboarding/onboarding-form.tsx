"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import {
  AuthHead,
  Button,
  Checkbox,
  CountedField,
  HiddenField,
  TextField,
  useFieldErrors,
} from "@/components/ui";
import {
  AGE_CONFIRMATION_FIELD,
  AGE_CONFIRMATION_HINT,
  AGE_CONFIRMATION_LABEL,
  AGE_CONFIRMATION_REQUIRED,
  AGE_CONFIRMATION_VALUE,
} from "@/lib/age-confirmation";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { DISPLAY_NAME_MAX } from "@/lib/limits";
import { isValidUsername, normalizeUsername, USERNAME_RULE_MESSAGE } from "@/lib/username";

import { completeOnboarding, type AuthState } from "../actions";

type Availability = "idle" | "checking" | "available" | "taken" | "invalid" | "unknown";

export function OnboardingForm({
  next,
  askAge = false,
}: {
  next?: string;
  /** No 18+ confirmation on record yet (a first Google sign-in). */
  askAge?: boolean;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(completeOnboarding, {});
  // Controlled fields must not replace what was typed before hydration
  // (see useHydrated): they stay disabled until the page is live.
  const ready = useHydrated();
  const [username, setUsername] = useState("");
  const [availability, setAvailability] = useState<Availability>("idle");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  // The server's own sentences, said under the field before the round trip.
  const { errors, form } = useFieldErrors({
    words: {
      username: { missing: "Choose a handle.", wrong: USERNAME_RULE_MESSAGE },
      display_name: "Display name is required.",
      [AGE_CONFIRMATION_FIELD]: AGE_CONFIRMATION_REQUIRED,
    },
  });
  const ageError = errors[AGE_CONFIRMATION_FIELD] ?? (state.field === "age" ? state.error : undefined);

  // Synchronous states (idle/invalid/checking) are set in the change handler;
  // the effect only owns the debounced network step, so no setState runs
  // synchronously inside it.
  const handleUsernameChange = (raw: string) => {
    setUsername(raw);
    const value = normalizeUsername(raw);
    if (!value) setAvailability("idle");
    else if (!isValidUsername(value)) setAvailability("invalid");
    else setAvailability("checking");
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (availability !== "checking") return;

    const value = username.trim().toLowerCase();
    const thisRequest = ++requestIdRef.current;
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/onboarding/username-check?username=${encodeURIComponent(value)}`
        );
        const data = (await res.json()) as { available: boolean; reason?: string };
        if (requestIdRef.current !== thisRequest) return;
        if (data.reason === "unknown") setAvailability("unknown");
        else setAvailability(data.available ? "available" : "taken");
      } catch {
        if (requestIdRef.current === thisRequest) setAvailability("unknown");
      }
    }, 400);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [username, availability]);

  return (
    <>
      <AuthHead step="1 of 2" title={<><strong>What should we</strong> call you?</>} />

      <form action={action} {...form} className="grid gap-4">
        <fieldset disabled={!ready} className="contents">
        {/* Where this account was headed before it had to pick a handle. */}
        {next && <HiddenField name="next" value={next} />}
        <TextField
          id="onb-username"
          label="Handle"
          name="username"
          required
          prefix="@"
          placeholder="drossi_integrale"
          autoComplete="username"
          pattern="[a-zA-Z0-9_]{3,30}"
          value={username}
          onChange={(e) => handleUsernameChange(e.target.value)}
          className="max-w-none"
          hint="Letters, numbers, underscores. It can't be changed once set."
          error={errors.username ?? (state.field === "age" ? undefined : state.error)}
          status={
            availability === "checking"
              ? "Checking availability…"
              : availability === "available"
                ? "Available"
                : availability === "taken"
                  ? "That handle is taken."
                  : availability === "invalid" && username.length > 0
                    ? "3-30 characters: letters, numbers, underscores"
                    : ""
          }
        />
        <CountedField
          id="onb-display-name"
          name="display_name"
          label="Display name"
          max={DISPLAY_NAME_MAX}
          required
          placeholder="Dana Rossi"
          autoComplete="name"
          hint="You can change this any time in Settings."
          error={errors.display_name}
        />
        {askAge && (
          <Checkbox
            id="onb-age"
            name={AGE_CONFIRMATION_FIELD}
            value={AGE_CONFIRMATION_VALUE}
            required
            label={AGE_CONFIRMATION_LABEL}
            hint={
              <span id="onb-age-hint">{ageError || AGE_CONFIRMATION_HINT}</span>
            }
            aria-describedby="onb-age-hint"
            aria-invalid={Boolean(ageError) || undefined}
          />
        )}
        {/* Both go on to the car step (7.2), which keeps the destination. */}
        <Button type="submit" variant="live" loading={pending} pendingLabel="Saving…" className="w-full">
          Next: your car
        </Button>
        </fieldset>
      </form>
    </>
  );
}
