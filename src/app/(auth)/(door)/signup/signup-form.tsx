"use client";

import { useActionState, useEffect, useState, type FormEvent } from "react";

import {
  Alert,
  AuthHead,
  AuthOr,
  Button,
  ButtonLink,
  Checkbox,
  FieldError,
  FieldHint,
  FieldSuccess,
  HiddenField,
  PasswordField,
  TextField,
  TextLink,
} from "@/components/ui";
import {
  AGE_CONFIRMATION_FIELD,
  AGE_CONFIRMATION_HINT,
  AGE_CONFIRMATION_LABEL,
  AGE_CONFIRMATION_REQUIRED,
  AGE_CONFIRMATION_VALUE,
} from "@/lib/age-confirmation";

import { resendSignupEmail, signup, type AuthState } from "../../actions";
import { OAuthButton } from "../../oauth-button";

export function SignupForm({
  next,
  google = false,
}: {
  next?: string;
  /** Google sign-in is switched on in Supabase (lib/auth-providers). */
  google?: boolean;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signup, {});
  const [errors, setErrors] = useState<FieldErrors>({});
  const carry = next ? `?next=${encodeURIComponent(next)}` : "";

  // Validation speaks the Livesheet field-error language (the tinted field
  // plus a line under it), not the browser's bubbles: the form is
  // noValidate and an empty or malformed submit stops here, before the
  // server action, with the reason under the field it belongs to.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const found = validateSignup(new FormData(event.currentTarget));
    setErrors(found);
    if (found.email || found.password || found.age) {
      event.preventDefault();
      const first = found.email ? "signup-email" : found.password ? "signup-password" : "signup-age";
      document.getElementById(first)?.focus();
    }
  }

  function clear(field: keyof FieldErrors) {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  }

  // 7.2: the confirmation link went out. Its own view, naming the address,
  // held in the page and never in the address bar.
  if (state.sentTo) return <CheckEmail email={state.sentTo} next={next} carry={carry} />;

  return (
    <>
      <AuthHead
        title={<><strong>Join</strong> DRVN.</>}
        lede="Buy and sell parts for modified cars. Find what fits yours."
      />

      {/* OS-W31: joining is open; the invitation step is gone. */}
        <form action={action} onSubmit={onSubmit} noValidate className="grid gap-4">
          {next && <HiddenField name="next" value={next} />}
          {state.error && !state.field && (
            <Alert tone="live" role="alert" title="Couldn't create your account">
              {state.error}
            </Alert>
          )}
          <TextField
            // Remount with what was typed after a failed submit — React resets
            // the form when the action returns, which used to empty this box.
            key={state.email ?? ""}
            defaultValue={state.email}
            id="signup-email"
            label="Email"
            name="email"
            type="email"
            required
            placeholder="you@somewhere"
            autoComplete="email"
            className="max-w-none"
            hint="Used for offers, orders and payouts. Never shown publicly."
            error={errors.email ?? (state.field === "email" ? state.error : undefined)}
            onInput={() => clear("email")}
          />
          <PasswordField
            id="signup-password"
            label="Password"
            name="password"
            required
            minLength={8}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            className="max-w-none"
            hint="8 or more characters. Length is what really counts."
            error={errors.password ?? (state.field === "password" ? state.error : undefined)}
            onInput={() => clear("password")}
          />
          {/* R69-age: the Terms require 18+; the action refuses without it. */}
          <Checkbox
            id="signup-age"
            name={AGE_CONFIRMATION_FIELD}
            value={AGE_CONFIRMATION_VALUE}
            label={AGE_CONFIRMATION_LABEL}
            hint={
              <span id="signup-age-hint">
                {(errors.age ?? (state.field === "age" ? state.error : undefined)) || AGE_CONFIRMATION_HINT}
              </span>
            }
            aria-describedby="signup-age-hint"
            aria-invalid={Boolean(errors.age ?? (state.field === "age" ? state.error : undefined)) || undefined}
            onChange={() => clear("age")}
          />
          <Button
            type="submit"
            variant="live"
            loading={pending}
            pendingLabel="Creating…"
            className="w-full"
          >
            Create account
          </Button>
          <FieldHint>
            By creating an account you agree to the{" "}
            <TextLink href="/terms">
              Terms
            </TextLink>{" "}
            and{" "}
            <TextLink href="/privacy">
              Privacy Policy
            </TextLink>
            .
          </FieldHint>
        </form>

      {google && (
        <>
          <AuthOr />
          <OAuthButton next={next} />
        </>
      )}

      <p className="authswap">
        Already have an account? <TextLink href={`/login${carry}`}>Sign in</TextLink>
      </p>
    </>
  );
}

/** Seconds between sends of the link, on top of the server's own limit. */
export const RESEND_WAIT_SECONDS = 60;

/**
 * "Check your email": where the link went, the way back to sign in, and
 * "Send it again" after a wait. The answer is the same whether or not the
 * address already had an account, so the last hint gives the way out to
 * someone who has one: sign in, or reset the password.
 */
export function CheckEmail({ email, next, carry }: { email: string; next?: string; carry: string }) {
  const [wait, setWait] = useState(RESEND_WAIT_SECONDS);
  // Each send starts the wait again.
  const [state, action, pending] = useActionState<AuthState, FormData>(async (previous, data) => {
    const result = await resendSignupEmail(previous, data);
    setWait(RESEND_WAIT_SECONDS);
    return result;
  }, {});
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  return (
    <>
      <AuthHead
        title={<><strong>Check</strong> your email.</>}
        lede={<>We sent a link to {email}. Open it to confirm your account, then sign in.</>}
      />
      <ButtonLink href={`/login${carry}`}>Back to sign in</ButtonLink>
      <form action={action} className="grid gap-2">
        <HiddenField name="email" value={email} />
        {next && <HiddenField name="next" value={next} />}
        <Button type="submit" variant="ghost" disabled={wait > 0} loading={pending} pendingLabel="Sending…">
          Send it again
        </Button>
        {state.error ? (
          <FieldError>{state.error}</FieldError>
        ) : state.ok ? (
          <FieldSuccess role="status">{state.ok}</FieldSuccess>
        ) : wait > 0 ? (
          <FieldHint aria-live="polite">You can send it again in {wait} seconds.</FieldHint>
        ) : null}
      </form>
      <FieldHint>
        No email after a few minutes? Check spam. If you&apos;ve joined before, <TextLink href={`/login${carry}`}>sign in</TextLink> or{" "}
        <TextLink href={`/login/forgot${carry}`}>reset your password</TextLink>.
      </FieldHint>
    </>
  );
}

type FieldErrors = { email?: string; password?: string; age?: string };

function validateSignup(data: FormData): FieldErrors {
  const email = String(data.get("email") ?? "").trim();
  const password = String(data.get("password") ?? "");
  const errors: FieldErrors = {};
  if (!email) errors.email = "Enter your email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    errors.email = "That doesn't look like an email address.";
  if (!password) errors.password = "Choose a password.";
  else if (password.length < 8) errors.password = "Use at least 8 characters.";
  if (data.get(AGE_CONFIRMATION_FIELD) !== AGE_CONFIRMATION_VALUE) errors.age = AGE_CONFIRMATION_REQUIRED;
  return errors;
}
