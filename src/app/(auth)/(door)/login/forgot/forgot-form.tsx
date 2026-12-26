"use client";

import { useActionState, useId, useState } from "react";

import { Button, FormStatus, ResultNote, TextField, useFieldErrors } from "@/components/ui";
import { requestPasswordReset, type AuthState } from "@/app/(auth)/actions";

export function ForgotForm() {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    requestPasswordReset,
    {}
  );
  const statusId = useId();
  // Kept across the send, so "Send it again" goes to the same address.
  const [email, setEmail] = useState("");
  const sent = Boolean(state.ok);
  // The server's own sentence for an empty field, said before the round trip.
  const { errors, form } = useFieldErrors({ words: { email: "Enter the email address on your account." } });

  return (
    <form action={formAction} {...form} className="grid gap-4">
      <TextField
        id="forgot-email"
        label="Email"
        name="email"
        type="email"
        required
        autoComplete="email"
        placeholder="you@somewhere"
        className="!max-w-none"
        aria-describedby={statusId}
        value={email}
        onChange={(event) => setEmail(event.currentTarget.value)}
        error={errors.email}
      />

      {/* Once sent, the black button goes grey: the way on is in the email. */}
      <Button type="submit" variant={sent ? "default" : "live"} loading={pending} pendingLabel="Sending…">{sent ? "Send it again" : "Send the link"}</Button>

      {/* The words said once it is sent are deliberately identical whether or
          not the address exists, so this never becomes a way to test which
          emails have accounts. They are said beside the button, with a tick
          (DESIGN.md, "Saying it worked"). */}
      {/* The refusal is the alert; the one status on the page is the tick. */}
      <FormStatus id={statusId} tone="error" role="alert">
        {state.error}
      </FormStatus>
      <ResultNote ok={state.error ? null : state.ok} />
    </form>
  );
}
