"use client";

import { useActionState, useState } from "react";

import { Button, Dialog, DialogActions, DialogPanel, DialogTitle, FieldHint, HiddenField, ResultNote, TextLink } from "@/components/ui";

import { blockMember, unblockMember, type BlockState } from "./block-actions";

/**
 * Block / Unblock a member (N54). Quiet, like Report: a jumplink-weight
 * button, then one confirm. The other member is never told.
 *
 * Given `open` and `onOpenChange` it draws no button: something else opens
 * it (a "Block" row in a Menu), and the confirm is a dialog. Focus goes back
 * to whatever had it when the dialog opened.
 */
export function BlockButton({
  memberId,
  memberName,
  blocked = false,
  open,
  onOpenChange,
}: {
  memberId: string;
  memberName: string;
  blocked?: boolean;
  /** Opened from elsewhere: the confirm is a dialog, and no button is drawn. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState<BlockState, FormData>(blocked ? unblockMember : blockMember, {});

  if (open !== undefined) {
    const close = () => onOpenChange?.(false);
    const verb = blocked ? "Unblock" : "Block";
    return (
      <Dialog open={open} onClose={close} label={`${verb} ${memberName}`} align="center">
        <DialogPanel className="text-left">
          <DialogTitle>
            {verb} {memberName}?
          </DialogTitle>
          <FieldHint className="mt-1">
            {blocked
              ? "They won't be told."
              : "They won't be told. Messages about an order you share still go through."}
          </FieldHint>
          {state.ok ? (
            // Done: the asking is over, and the dialog's one way out says so.
            <div className="mt-4">
              <ResultNote ok={state.ok} />
              <DialogActions>
                <Button onClick={close}>Done</Button>
              </DialogActions>
            </div>
          ) : (
            <form action={action} className="mt-4">
              <HiddenField name="member_id" value={memberId} />
              <ResultNote error={state.error ?? null} />
              <DialogActions>
                <Button onClick={close}>Cancel</Button>
                <Button type="submit" variant="live" loading={pending} pendingLabel={blocked ? "Unblocking…" : "Blocking…"}>
                  {verb} {memberName}
                </Button>
              </DialogActions>
            </form>
          )}
        </DialogPanel>
      </Dialog>
    );
  }

  if (state.ok) return <ResultNote ok={state.ok} />;

  // The same small grey words as Report beside it: two quiet ways out,
  // neither louder than the other. Still a full 40px to press on a phone.
  if (!confirming && !blocked) {
    return (
      <TextLink tone="fine" press onClick={() => setConfirming(true)}>
        Block
      </TextLink>
    );
  }

  return (
    <form action={action} className="inline-flex flex-wrap items-center gap-2">
      <HiddenField name="member_id" value={memberId} />
      {!blocked && <span className="text-label text-ink-3">Block {memberName}? They won&apos;t be told.</span>}
      <Button type="submit" variant="quiet" loading={pending} pendingLabel={blocked ? "Unblocking…" : "Blocking…"}>
        {blocked ? "Unblock" : `Block ${memberName}`}
      </Button>
      {!blocked && (
        <Button variant="quiet" onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      )}
      <ResultNote error={state.error ?? null} />
    </form>
  );
}
