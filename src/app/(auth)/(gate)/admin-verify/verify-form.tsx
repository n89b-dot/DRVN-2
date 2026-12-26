"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, FieldError, RowMeta, TextField, useFieldErrors } from "@/components/ui";
import { dayTimeSaid } from "@/lib/format";

/** What the operator checks with the new member before confirming it (N136). */
function AwaitingConfirmation({ factorId, enrolledAt }: { factorId: string; enrolledAt?: string }) {
  return <div role="status">
    <p className="mb-2">Your authenticator is set up. Before the console opens, the operator who added you has to confirm it with you, by phone or in person.</p>
    <p className="mb-2">Read them this reference:</p>
    <p className="my-2 break-all"><code>{factorId}</code></p>
    {enrolledAt && <RowMeta>Set up {dayTimeSaid(enrolledAt)}</RowMeta>}
    <p className="mt-2">If you didn&apos;t set this one up, tell the operator: someone else has your password.</p>
  </div>;
}

export function AdminVerifyForm({ factorId, next = "/admin", awaitingConfirmation }: {
  factorId?: string;
  next?: string;
  /** A promoted member the operator hasn't confirmed yet: once their factor
   *  is verified they are shown its reference instead of the console. */
  awaitingConfirmation?: { factorId?: string; enrolledAt?: string };
}) {
  const [factor, setFactor] = useState(factorId);
  const [enrollment, setEnrollment] = useState<{ qr_code: string; secret: string }>();
  const [confirmed, setConfirmed] = useState<{ factorId: string; enrolledAt?: string } | undefined>(
    awaitingConfirmation?.factorId ? { factorId: awaitingConfirmation.factorId, enrolledAt: awaitingConfirmation.enrolledAt } : undefined
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { errors, form } = useFieldErrors({
    words: { code: { missing: "Enter the 6 digit code from your authenticator.", wrong: "The code is 6 digits. Check it and try again." } },
  });
  async function enroll() {
    setBusy(true); setError("");
    try {
      const auth = createClient().auth;
      const { data: factors, error: listError } = await auth.mfa.listFactors();
      if (listError) throw listError;
      for (const existing of factors.all.filter((f) => f.factor_type === "totp" && f.status === "unverified")) {
        const result = await auth.mfa.unenroll({ factorId: existing.id }); if (result.error) throw result.error;
      }
      const { data, error } = await auth.mfa.enroll({ factorType: "totp", friendlyName: "DRVN admin" });
      if (error) throw error;
      setFactor(data.id); setEnrollment(data.totp);
    } catch { setError("Authenticator setup failed. Please retry."); }
    finally { setBusy(false); }
  }
  async function verify(form: FormData) {
    if (!factor) return;
    setBusy(true); setError("");
    try {
      const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: factor, code: String(form.get("code") || "").trim() });
      if (error) throw error;
      if (awaitingConfirmation) {
        setEnrollment(undefined);
        setConfirmed({ factorId: factor, enrolledAt: new Date().toISOString() });
        return;
      }
      window.location.assign(next);
    } catch { setError("The code was not accepted. Try the current code from your authenticator."); }
    finally { setBusy(false); }
  }
  if (confirmed) return <AwaitingConfirmation factorId={confirmed.factorId} enrolledAt={confirmed.enrolledAt} />;
  return <>
    {/* The page's one black button: setting up, then Verify (7.2). */}
    {!factor && <Button variant="live" disabled={busy} onClick={enroll}>Set up authenticator</Button>}
    {!factor && error && <FieldError id="admin-code-err">{error}</FieldError>}
    {enrollment && <div>
      {/* The auth service returns a data URL, displayed only during enrollment. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrollment.qr_code} width={220} height={220} alt="Scan with your authenticator app" />
      <p className="my-2 break-all">Manual setup key: <code>{enrollment.secret}</code></p>
      <RowMeta>Save this key in your password manager for recovery.</RowMeta>
    </div>}
    {factor && <form action={verify} {...form} className="grid gap-4">
      <TextField id="admin-code" label="Authenticator code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required placeholder="000000" className="!max-w-none" error={errors.code ?? (error || undefined)} />
      <Button variant="live" type="submit" disabled={busy}>Verify</Button>
    </form>}
  </>;
}
