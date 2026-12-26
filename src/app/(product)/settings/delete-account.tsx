"use client";

import { Alert, Button, ButtonLink, FieldError, TextField, UnconfirmedOutcome, useFieldErrors } from "@/components/ui";
import { deletionStatusNotice, type DeletionStatus } from "@/lib/account-deletion-status";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";

import { deleteAccount, type ActionState } from "../garage/actions";
import { ReconfirmIdentity, type IdentityProof } from "./reconfirm-identity";

const UNCONFIRMED =
  "Couldn't confirm whether your deletion request went through. Reload to check — if it did, you'll be signed out.";

/**
 * Deliberately awkward: its own pane in Settings, a typed confirmation and
 * fresh proof it's the owner (the password, or Google again for
 * Google-only members: N41). The delete is the pane's one black button
 * (7.2); keeping the account goes back to Settings. The action refuses
 * while orders are in flight so a counterparty is never left stranded
 * mid-trade.
 *
 * A lost response never puts the delete back: the request may already be
 * in, so the member reloads to see where it stands.
 */
export function DeleteAccount({
  proof,
  status = null,
  statusUnknown = false,
}: {
  proof: IdentityProof;
  status?: DeletionStatus;
  /** Where an earlier request stands couldn't be read: said, and the pane still works. */
  statusUnknown?: boolean;
}) {
  const [state, action, pending] = useRecoverableAction<ActionState>(deleteAccount, UNCONFIRMED);
  // N35: where an earlier request stands, in the member's own words.
  const notice = deletionStatusNotice(status);
  // The server's own sentence for the word, under its field before the round trip.
  const { errors, form } = useFieldErrors({
    words: { confirm: "Type DELETE to confirm.", current_password: "Enter your password." },
    check: (data) => (String(data.get("confirm") ?? "").trim() && data.get("confirm") !== "DELETE" ? { confirm: "Type DELETE to confirm." } : {}),
  });

  if (state.error === UNCONFIRMED) return <UnconfirmedOutcome>{UNCONFIRMED}</UnconfirmedOutcome>;

  return (
    <form action={action} {...form} className="grid gap-3">
      {notice && <Alert title={notice.title}>{notice.body}</Alert>}
      {statusUnknown && (
        <Alert title="We couldn't check for an earlier request">
          If you&apos;ve already asked to delete your account, it still stands. You can still ask here.
        </Alert>
      )}
      <TextField
        id="delete-account-confirm"
        label={
          <>
            Type <b>DELETE</b> to confirm
          </>
        }
        name="confirm"
        required
        autoComplete="off"
        placeholder="DELETE"
        className="!max-w-none"
        error={errors.confirm}
      />
      <ReconfirmIdentity
        id="delete-account-password"
        proof={proof}
        returnTo="/settings/delete"
        disabled={pending}
        needsGoogle={state.reauth === "oauth"}
        error={errors.current_password}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="live" loading={pending} pendingLabel="Deleting…">
          {notice ? "Ask again" : "Delete my account"}
        </Button>
        <ButtonLink href="/settings">Keep my account</ButtonLink>
      </div>
      {state.error && (
        <FieldError aria-live="polite">
          {state.error}
        </FieldError>
      )}
    </form>
  );
}
