
import { AuthHead, ButtonLink, FieldHint, TextLink } from "@/components/ui";
import { getViewer } from "@/lib/supabase/page-context";

export const metadata = { title: "Email change - DRVN" };

/**
 * Where an email-change link lands when it didn't sign anyone in
 * (src/app/(auth)/confirm/route.ts). With both addresses confirming, the
 * first link verifies without a session; Settings would bounce a signed-out
 * visitor to Login without saying the link worked. Public, so it says so to
 * anyone, and offers Settings to a visitor who is signed in.
 */
export default async function EmailChangeResultPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const { step } = await searchParams;
  const done = step === "done";
  const viewer = await getViewer();

  return (
    <>
      <AuthHead
        title={done ? <><strong>Sign-in email</strong> updated.</> : <><strong>One link</strong> confirmed.</>}
        lede={done
          ? "The change is complete. Sign in with your new address from now on."
          : "The change completes once the link sent to the other address has been opened too. It can be opened on any device."}
      />
      {viewer ? (
        <ButtonLink href="/settings?changed=email" variant="live">Go to Settings</ButtonLink>
      ) : (
        <ButtonLink href={`/login?next=${encodeURIComponent("/settings?changed=email")}`} variant="live">Sign in</ButtonLink>
      )}
      <FieldHint>
        Didn&apos;t ask for this? <TextLink href="/login/forgot">Reset your password</TextLink>
      </FieldHint>
    </>
  );
}
