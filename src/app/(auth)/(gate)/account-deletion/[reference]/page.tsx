
import { AuthHead, ButtonLink, FieldHint, TextLink } from "@/components/ui";
import { DELETION_REFERENCE, deletionReferenceNotice } from "@/lib/account-deletion-status";
import { reportError } from "@/lib/monitoring";
import { createAdminClient } from "@/lib/supabase/admin";

// A capability link: the reference is the member's to share or not, so the
// page stays out of search results and never hands it on as a referrer.
export const metadata = {
  title: "Account deletion - DRVN",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

/**
 * Where a deletion stands, for a member who was signed out when cleanup was
 * queued (OS-W11 follow-up). The worker bans the sign-in before it records an
 * operator step or completion, so Settings (my_account_deletion_status) never
 * reached them. A hold pauses before the ban (20261108130400) and names the
 * order to settle, which this page links to through sign-in. The reference is
 * the job id handed to the signed-in member when cleanup was queued (/login's
 * deletion notice links here); it is unguessable and the page shows only the
 * case's state, when it last changed and any order holding it, never who the
 * member is.
 */
export default async function AccountDeletionStatusPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;

  let outcome: string | null = null;
  let updatedAt: string | null = null;
  let holdOrderId: string | null = null;
  let blockerCode: string | null = null;
  let failed = false;
  if (DELETION_REFERENCE.test(reference)) {
    // account_deletion_requests is the owner's own row under RLS, and the
    // owner can't sign in any more: read it with the service role, by the
    // reference alone.
    const { data, error } = await createAdminClient()
      .from("account_deletion_requests")
      .select("outcome, updated_at, hold_order_id, blocker_code")
      .eq("job_id", reference)
      .order("updated_at", { ascending: false })
      .limit(1);
    if (error) {
      failed = true;
      reportError("[account-deletion] status lookup failed", { error });
    } else if (data?.[0]) {
      outcome = data[0].outcome;
      updatedAt = data[0].updated_at;
      holdOrderId = data[0].outcome === "temporary_financial_hold" ? data[0].hold_order_id : null;
      blockerCode = data[0].outcome === "temporary_financial_hold" ? data[0].blocker_code : null;
    }
  }
  const notice = outcome ? deletionReferenceNotice(outcome, holdOrderId, blockerCode) : null;

  return (
    <>
      {failed ? (
        <AuthHead title="Couldn't check right now." lede="Nothing has changed. Reload this page in a minute." />
      ) : notice ? (
        <>
          <AuthHead title={`${notice.title}.`} lede={notice.body} />
          {/* OS-W11: a held deletion leaves sign-in in place, so the order
              that holds it is one sign-in away. */}
          {holdOrderId && (
            <ButtonLink href={`/login?next=${encodeURIComponent(`/orders/${holdOrderId}`)}`} variant="live">{blockerCode === "open_chargeback" ? "Sign in to see the order" : "Sign in to settle it"}</ButtonLink>
          )}
          {updatedAt && <FieldHint>Last updated {new Date(updatedAt).toLocaleDateString()}.</FieldHint>}
        </>
      ) : (
        <AuthHead
          title="No deletion request found."
          lede="Check the link you were given when you asked for deletion. Questions: hello@drvn.app."
        />
      )}
      <p className="authswap">
        <TextLink href="/">Back to DRVN</TextLink>
      </p>
    </>
  );
}
