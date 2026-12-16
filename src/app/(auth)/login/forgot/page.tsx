
import { ForgotForm } from "./forgot-form";
import { SectionLabel, TextLink } from "@/components/ui";

export const metadata = { title: "Reset your password - DRVN" };

/**
 * The recovery entry point. `requestPasswordReset` was written and reachable
 * from nowhere — there was no link on the sign-in sheet and no page at the
 * emailed link's destination, so a locked-out account was permanently lost.
 */
export default function ForgotPasswordPage() {
  return (
    <div className="sheet-card">
      <SectionLabel>Access · recovery</SectionLabel>
      <h1 className="mt-1">
        Lost your <span className="live-word">key.</span>
      </h1>
      <p className="mt-2 text-body text-dim">
        Give us the address on your account and we&apos;ll send a link to set a new password.
      </p>

      <ForgotForm />

      <p className="mt-5 text-body text-dim">
        Remembered it? <TextLink href="/login">Back to sign in</TextLink>
      </p>
    </div>
  );
}
