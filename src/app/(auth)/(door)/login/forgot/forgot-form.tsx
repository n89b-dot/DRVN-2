"use client";

import { useActionState, useId, useState } from "react";

import { Button, FormStatus, TextField } from "@/components/ui";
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

  return (
    <form action={formAction} className="grid gap-4">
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
      />

      {/* Once sent, the black button goes grey: the way on is in the email. */}
      <Button type="submit" variant={sent ? "default" : "live"} disabled={pending}>
        {pending ? "Sending…" : sent ? "Send it again" : "Send the link"}
      </Button>

      {/* One live region for both outcomes: the success copy is deliberately
          identical whether or not the address exists, so this never becomes a
          way to test which emails have accounts. */}
      <FormStatus id={statusId} tone={state.error ? "error" : "note"}>
        {state.error ?? state.ok}
      </FormStatus>
    </form>
  );
}
