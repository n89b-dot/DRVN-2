"use client";

import { useState } from "react";

import { Button, FieldError, FieldHint, PasswordField } from "@/components/ui";
import { SUPPORT_EMAIL } from "@/lib/auth-errors";
import { startGoogleSignIn } from "@/lib/google-sign-in";

/** How this member can prove it's them, worked out on the server (page.tsx). */
export type IdentityProof = {
  /** The account has email-and-password sign-in. */
  usesPassword: boolean;
  /** Google sign-in is switched on for the project. */
  google: boolean;
  /** The session shows a sign-in within the re-authentication window. */
  confirmedRecently: boolean;
};

/**
 * The "confirm it's you" step inside the email-change and delete-account
 * forms (N41). The server decides (lib/confirm-identity); this only offers
 * the right proof:
 *  - members with a password type it, posted as `current_password`;
 *  - Google-only members, who have no password to type (N45), continue with
 *    Google again and come back to `returnTo` to finish.
 */
export function ReconfirmIdentity({
  id,
  proof,
  returnTo,
  disabled,
  value,
  onChange,
  needsGoogle = false,
  error: fieldError,
}: {
  id: string;
  proof: IdentityProof;
  /** Where Google brings the member back to (an in-app path). */
  returnTo: string;
  disabled?: boolean;
  value?: string;
  onChange?: (value: string) => void;
  /** The server just refused for want of a fresh Google sign-in. */
  needsGoogle?: boolean;
  /** The form's line for a password left empty (`useFieldErrors`, under
   *  the name `current_password`). */
  error?: string;
}) {
  const [error, setError] = useState<string | null>(null);

  if (proof.usesPassword) {
    return (
      <PasswordField
        id={id}
        label="Your password"
        name="current_password"
        required
        autoComplete="current-password"
        value={value}
        onChange={onChange ? (event) => onChange(event.currentTarget.value) : undefined}
        disabled={disabled}
        hint="To confirm it's you."
        error={fieldError}
        className="!max-w-none"
        fieldClassName="!mb-0"
      />
    );
  }

  if (proof.confirmedRecently && !needsGoogle) {
    return <FieldHint>You confirmed it&apos;s you with Google a moment ago.</FieldHint>;
  }

  return (
    <div className="grid gap-2">
      <FieldHint className="max-w-[62ch]">
        You sign in with Google, so there&apos;s no password to type. Confirm it&apos;s you with
        Google, then finish here within ten minutes.
      </FieldHint>
      {proof.google ? (
        <div>
          <Button
            variant="ghost"
            disabled={disabled}
            onClick={async () => setError(await startGoogleSignIn(returnTo, { reconfirm: true }))}
          >
            Confirm with Google
          </Button>
        </div>
      ) : (
        <FieldHint>
          Google sign-in is unavailable right now. Email {SUPPORT_EMAIL} and we&apos;ll help.
        </FieldHint>
      )}
      {error && (
        <FieldError aria-live="polite">
          {error}
        </FieldError>
      )}
    </div>
  );
}
