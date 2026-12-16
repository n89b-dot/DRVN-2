import { Suspense } from "react";

import { DELETION_REFERENCE } from "@/lib/account-deletion-status";
import { googleSignInEnabled } from "@/lib/auth-providers";

import { Alert, TextLink } from "@/components/ui";

import { ForgetKeptWork } from "./forget-kept-work";
import { LoginForm } from "./login-form";

export const metadata = { title: "Log in - DRVN" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; message?: string; error?: string; deletion?: string; reference?: string; signed_out?: string }>;
}) {
  const [{ next, message, error, deletion, reference, signed_out: signedOut }, google] = await Promise.all([searchParams, googleSignInEnabled()]);
  // OS-W11 follow-up: once cleanup is queued the member can't sign in again,
  // so where it stands lives at a link of its own, not in Settings.
  const statusHref = reference && DELETION_REFERENCE.test(reference) ? `/account-deletion/${reference.toLowerCase()}` : null;

  return (
    <Suspense>
      {(signedOut === "1" || deletion === "requested") && <ForgetKeptWork />}
      {deletion === "requested" && (
        <Alert role="status" title="Deletion requested">
          Your account deletion request is queued and you have been signed out. Cleanup will retry if a service is unavailable. Records needed for existing transactions may be retained.
          {statusHref && (
            <>
              {" "}
              <TextLink href={statusHref}>
                Keep this link to see where it stands
              </TextLink>
              .
            </>
          )}
        </Alert>
      )}
      {/* The proxy's own code, read as a known notice only (N49). */}
      <LoginForm next={next} message={message ?? (error === "session-unavailable" ? error : undefined)} google={google} />
    </Suspense>
  );
}
