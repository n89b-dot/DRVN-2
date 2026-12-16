import { AuthHead, ButtonLink, TextLink } from "@/components/ui";
import { hasRecoveryAuthorisation } from "@/lib/reauthentication";
import { createClient } from "@/lib/supabase/server";

import { ResetForm } from "./reset-form";

export const metadata = {
  title: "Set a new password - DRVN",
  robots: { index: false, follow: false },
};

/**
 * Where the emailed recovery link lands. /confirm verifies the link and opens
 * a session before this renders. The form shows only for a session that was
 * opened from such a link within the hour (N20, read from its verified
 * claims): any other signed-in session is told to use Settings or send
 * itself a link, because this form doesn't ask for the current password.
 */
export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const signedIn = !error && Boolean(data?.claims.sub);

  // No session means the link was old, used, or never opened: say so before
  // someone types two passwords, and offer a fresh link.
  if (!signedIn) {
    return (
      <>
        <AuthHead
          title={<><strong>This link</strong> has expired.</>}
          lede="Reset links work once and only for a short time. Send yourself a new one."
        />
        <ButtonLink href="/login/forgot" variant="live">
          Send a new link
        </ButtonLink>
        <p className="authswap">
          <TextLink href="/login">Back to sign in</TextLink>
        </p>
      </>
    );
  }

  if (!hasRecoveryAuthorisation(data!.claims)) {
    return (
      <>
        <AuthHead
          title={<><strong>Open this page</strong> from a reset link.</>}
          lede="Setting a password here needs a fresh link from your email. To change it while you're signed in, use Settings with your current password."
        />
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/login/forgot" variant="live">
            Email me a reset link
          </ButtonLink>
          <ButtonLink href="/settings/account">Go to Settings</ButtonLink>
        </div>
      </>
    );
  }

  return (
    <>
      <AuthHead
        title={<><strong>Set</strong> a new password.</>}
        lede="Pick something at least 8 characters long. You'll be signed in straight after."
      />
      <ResetForm />
    </>
  );
}
