"use client";

import {
  authHref,
  authIntentCopy,
  authReturnTo,
  rememberAuthIntent,
  type AuthIntent,
  type AuthIntentSubject,
} from "@/lib/auth-intent";

import { ButtonLink } from "./button";
import { Dialog, DialogActions, DialogPanel } from "./dialog";
import { Note } from "./note";
import { SectionLabel } from "./section-label";

/**
 * The one place DRVN asks a signed-out visitor for an account.
 *
 * Make an Offer and Buy Now used to jump straight to /login — a public page
 * replaced by a form, with no explanation and the original intent lost. This
 * says what the account is *for* in that specific moment and hands both auth
 * routes a `next` that carries the action back to this listing.
 *
 * One component, contextual copy: Save, Follow and List a part use the same
 * dialog rather than each growing their own.
 */
export function AuthIntentDialog({
  open,
  onClose,
  intent,
  /** Internal path to come back to — the action is appended as `?action=`. */
  returnPath,
  resume = true,
  subject,
}: {
  open: boolean;
  onClose: () => void;
  intent: AuthIntent;
  returnPath: string;
  /**
   * Whether the destination needs `?action=` to resume something. False when
   * the destination *is* the action — /sell has nothing to reopen, so tagging
   * it would leave a parameter on the URL that means nothing.
   */
  resume?: boolean;
  /** What the action is about — a save or like on a build reads differently
   *  from one on a part. */
  subject?: AuthIntentSubject;
}) {
  const copy = authIntentCopy(intent, subject);
  const returnTo = resume ? authReturnTo(returnPath, intent) : returnPath;
  // The way back carries `?action=`, and this browser notes it too: the
  // page acts on a like or a save only when both agree, so a shared link
  // with `?action=like` does nothing for someone who never pressed Like.
  const remember = resume ? () => rememberAuthIntent(intent, returnPath) : undefined;

  return (
    <Dialog open={open} onClose={onClose} label={copy.title} align="center">
      <DialogPanel>
        <SectionLabel variant="heading">Account needed</SectionLabel>
        <h2 className="mt-2 text-title-22 font-[600] leading-[1.15] tracking-[-0.02em]">
          {copy.title}
        </h2>
        <p className="mt-2 text-body text-ink-3">{copy.lead}</p>

        <ul className="authintent__why">
          {copy.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>

        <DialogActions>
          <ButtonLink href={authHref("/login", returnTo)} variant="live" className="flex-1" onClick={remember}>
            {copy.signIn}
          </ButtonLink>
          <ButtonLink href={authHref("/signup", returnTo)} variant="ghost" className="flex-1" onClick={remember}>
            Create account
          </ButtonLink>
        </DialogActions>
        <Note>{copy.returnNote}</Note>
      </DialogPanel>
    </Dialog>
  );
}
