"use client";

import { useActionState, useState } from "react";

import {
  Alert,
  AuthHead,
  AuthOr,
  Button,
  HiddenField,
  PasswordField,
  TextField,
  TextLink,
  useFieldErrors,
} from "@/components/ui";
import { LOGIN_NOTICES, loginNotice } from "@/lib/auth-errors";
import { AUTH_SIGN_IN_HEAD, authIntentFromNext } from "@/lib/auth-intent";
import { useHydrated } from "@/lib/hooks/useHydrated";

import { login, type AuthState } from "../../actions";
import { OAuthButton } from "../../oauth-button";

export function LoginForm({
  next,
  message,
  google = false,
}: {
  next?: string;
  message?: string;
  /** Google sign-in is switched on in Supabase (lib/auth-providers). */
  google?: boolean;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(login, {});
  // Controlled values must not replace input entered before hydration.
  const ready = useHydrated();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { errors, form } = useFieldErrors({ words: LOGIN_WORDS });
  // Every route out of this page keeps the destination: the signup swap and
  // the OAuth button used to drop it, so "create an account instead" or
  // "continue with Google" silently abandoned whatever brought you here.
  const carry = next ? `?next=${encodeURIComponent(next)}` : "";
  // Only known notices render, each with its own copy (N44, N49): the query
  // string never puts words on the page.
  const notice = loginNotice(message);
  // From an action (Make an offer, Save, Follow…): the head says what the
  // sign-in is for, from a fixed list (7.2, ruling 12).
  const intent = authIntentFromNext(next);
  const head = intent ? AUTH_SIGN_IN_HEAD[intent] : null;

  return (
    <>
      {head ? (
        <AuthHead title={<><strong>Sign in</strong> {head.to}</>} lede={head.back} />
      ) : (
        <AuthHead
          title={<><strong>Welcome</strong> back.</>}
          lede="Your garage, your listings, your orders — one sign-in."
        />
      )}

      {notice && (
        <Alert
          tone={LOGIN_NOTICES[notice].tone}
          ico={notice === "check-email" ? "✓" : undefined}
          role={notice === "check-email" || notice === "oauth-cancelled" ? "status" : "alert"}
          title={LOGIN_NOTICES[notice].title}
        >
          {LOGIN_NOTICES[notice].body}
        </Alert>
      )}

      <form action={action} {...form} className="grid gap-4">
        <HiddenField name="next" value={next ?? "/home"} />
        <TextField
          id="login-email"
          label="Email"
          name="email"
          type="email"
          required
          placeholder="you@somewhere"
          autoComplete="email"
          disabled={!ready}
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
          className="max-w-none"
          error={errors.email}
        />
        <PasswordField
          id="login-password"
          label="Password"
          labelEnd={
            /* The only route into account recovery — the reset actions existed
               with nothing linking to them. */
            <TextLink href="/login/forgot">
              Forgot it?
            </TextLink>
          }
          name="password"
          required
          autoComplete="current-password"
          disabled={!ready}
          value={password}
          onChange={(event) => setPassword(event.currentTarget.value)}
          className="max-w-none"
          error={errors.password ?? state.error}
        />
        <Button type="submit" variant="live" loading={pending} pendingLabel="Signing in…" disabled={!ready} className="w-full">
          Sign in
        </Button>
      </form>

      {google && (
        <>
          <AuthOr />
          <OAuthButton next={next} />
        </>
      )}

      <p className="authswap">
        New here? <TextLink href={`/signup${carry}`}>Create an account</TextLink>
      </p>
    </>
  );
}

/** Sign-in's own sentences, by field name. */
const LOGIN_WORDS = {
  email: { missing: "Enter your email address.", wrong: "That doesn't look like an email address." },
  password: "Enter your password.",
};
