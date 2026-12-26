"use client";

import { useActionState, useId } from "react";

import { Button, FormStatus, PasswordField, useFieldErrors } from "@/components/ui";
import { updatePassword, type AuthState } from "@/app/(auth)/actions";

export function ResetForm() {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(updatePassword, {});
  const errorId = useId();
  const { errors, form } = useFieldErrors({
    words: {
      password: { missing: "Choose a new password.", short: "Password must be at least 8 characters." },
      confirm: "Type the new password again.",
    },
    // The server's own sentence, said before the round trip.
    check: (data) => (data.get("confirm") && data.get("password") !== data.get("confirm") ? { confirm: "Those passwords don't match." } : {}),
  });

  return (
    <form action={formAction} {...form} className="grid gap-4">
      <PasswordField
        id="reset-password"
        label="New password"
        name="password"
        required
        minLength={8}
        autoComplete="new-password"
        className="!max-w-none"
        aria-describedby={errorId}
        error={errors.password}
      />

      <PasswordField
        id="reset-confirm"
        label="Confirm it"
        name="confirm"
        required
        autoComplete="new-password"
        className="!max-w-none"
        aria-describedby={errorId}
        error={errors.confirm}
      />

      <Button type="submit" variant="live" disabled={pending}>
        {pending ? "Saving…" : "Save and sign in"}
      </Button>

      <FormStatus id={errorId} role="alert">
        {state.error}
      </FormStatus>
    </form>
  );
}
