import { AuthHead, TextLink } from "@/components/ui";

import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Reset your password - DRVN" };

/**
 * The recovery entry point. `requestPasswordReset` was written and reachable
 * from nowhere — there was no link on the sign-in sheet and no page at the
 * emailed link's destination, so a locked-out account was permanently lost.
 */
export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHead
        title={<><strong>Lost</strong> your key.</>}
        lede="Give us the address on your account and we'll send a link to set a new password."
      />
      <ForgotForm />
      <p className="authswap">
        Remembered it? <TextLink href="/login">Back to sign in</TextLink>
      </p>
    </>
  );
}
