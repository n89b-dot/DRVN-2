"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  AuthIntentDialog,
  Button,
  Dialog,
  DialogPanel,
  DialogTitle,
  ResultNote,
  TextArea,
} from "@/components/ui";
import { clearActionFromAddress } from "@/lib/auth-intent";

import type { CommerceState } from "./action-types";
import { messageSeller } from "./message-actions";

/**
 * "Message seller" on a listing (R-directcontact, Neil's ruling: buyers may
 * message sellers). Asks one question in a dialog; the message lands in the
 * conversation with that seller, where they can answer.
 *
 * Signed out, the button opens the shared auth-intent dialog, which says why
 * an account is needed and brings the visitor back here with
 * `?action=message`. Back and signed in, the message dialog is open and
 * ready to write in. Nothing is sent for them: a message is the member's
 * own words.
 */
export function MessageSellerButton({
  listingId,
  sellerName,
  isLoggedIn,
  path,
  resume = false,
}: {
  listingId: string;
  sellerName: string;
  isLoggedIn: boolean;
  /** The part's page: where signing in returns to. */
  path: string;
  /** The page was opened with `action=message`. */
  resume?: boolean;
}) {
  const router = useRouter();
  // Back from signing in, the dialog is open on first render (state from
  // props, as Make an offer does it). Only for a signed-in member: a stale
  // link can't put a visitor in a form they can't send.
  const [open, setOpen] = useState(() => resume && isLoggedIn);
  const [askAuth, setAskAuth] = useState(false);
  const [body, setBody] = useState("");
  const [state, setState] = useState<CommerceState>({});
  const [pending, setPending] = useState(false);
  // One identity per message until the server confirms it, so a retry after
  // a lost response is the same message, not a second one.
  const messageId = useRef<string | null>(null);
  const [, startTransition] = useTransition();

  // `?action=message` comes off the address once, so a reload (or a shared
  // link) doesn't open the dialog again.
  const cleared = useRef(false);
  useEffect(() => {
    if (!resume || !isLoggedIn || cleared.current) return;
    cleared.current = true;
    clearActionFromAddress("message", path);
  }, [resume, isLoggedIn, path]);

  if (!isLoggedIn) {
    return (
      <>
        <Button onClick={() => setAskAuth(true)}>
          Message seller
        </Button>
        <AuthIntentDialog open={askAuth} onClose={() => setAskAuth(false)} intent="message" returnPath={path} />
      </>
    );
  }

  function send() {
    if (pending || !body.trim()) return;
    setPending(true);
    setState({});
    messageId.current ??= crypto.randomUUID();
    const data = new FormData();
    data.set("listing_id", listingId);
    data.set("message_id", messageId.current);
    data.set("body", body);
    startTransition(async () => {
      try {
        const result = await messageSeller({}, data);
        setState(result);
        if (result.ok) {
          messageId.current = null;
          setBody("");
          if (result.href) router.push(result.href);
        }
      } catch (error) {
        unstable_rethrow(error);
        setState({ error: "Couldn't confirm your message was sent. It's still here — try again." });
      } finally {
        setPending(false);
      }
    });
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        Message seller
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} label={`Message ${sellerName}`}>
        <DialogPanel className="text-left">
          <DialogTitle>Message {sellerName}</DialogTitle>
          {/* Send stays off until something is written, so there is nothing
              for the browser to refuse: its bubble is switched off. */}
          <form
            noValidate
            className="mt-3 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <TextArea
              id={`message-seller-${listingId}`}
              label="Your question about this part"
              hint="It goes to your conversation with the seller, where they can reply. Offers and buying stay on the listing."
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={4000}
              rows={4}
              readOnly={pending}
              required
            />
            <ResultNote error={state.error ?? null} ok={state.ok ?? null} />
            <Button type="submit" variant="live" loading={pending} pendingLabel="Sending…" disabled={!body.trim()}>
              Send
            </Button>
          </form>
        </DialogPanel>
      </Dialog>
    </>
  );
}
