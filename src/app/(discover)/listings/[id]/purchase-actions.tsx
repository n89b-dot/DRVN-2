"use client";

import { useRouter, unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";

import {
  addToCart,
  buyNow,
  makeOffer,
  type CommerceState,
} from "@/features/commerce/actions";
import {
  AuthIntentDialog,
  Badge,
  Button,
  buttonClass,
  ButtonLink,
  Dialog,
  DialogActions,
  DialogPanel,
  DialogTitle,
  FieldError,
  FieldHint,
  FilterButton,
  FilterGroup,
  MobileActionBar,
  Note,
  PaymentModeNotice,
  TextArea,
  TextField,
  useFieldErrors,
} from "@/components/ui";
import type { AuthIntent } from "@/lib/auth-intent";
import { cx } from "@/lib/format";
import { deliveryLabel } from "@/lib/marketplace/delivery";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { readCents, whyNotMoney } from "@/lib/money";
import { OFFER_ABOVE_ASKING } from "@/lib/offer-amount";

import { NegotiateForMe } from "./negotiate-for-me";

export function PurchaseActions({
  listingId,
  isLoggedIn,
  isOwn,
  isActive,
  paymentsLive,
  priceCents,
  shippingCents,
  shippingMode,
  offerFloorCents = null,
  myOffer = null,
  resumeAction = null,
  returnPath,
  agentOffers = false,
  agentRefusal = null,
}: {
  /** The seller's minimum, only when they chose to show it (O-3). */
  offerFloorCents?: number | null;
  /** The viewer's own live offer on this part, if any. */
  myOffer?: { id: string; amountCents: number; counterCents: number | null } | null;
  listingId: string;
  isLoggedIn: boolean;
  isOwn: boolean;
  isActive: boolean;
  paymentsLive: boolean;
  priceCents: number;
  shippingCents: number;
  /** How it ships ("drvn": DRVN Shipping, a carrier rate worked out at
   *  checkout). The bar's shipping line says it as the part page does. */
  shippingMode?: string;
  /** `?action=` on the URL — the intent this visitor authenticated to resume. */
  resumeAction?: AuthIntent | null;
  returnPath?: string;
  /** "Negotiate for me" is offered (A3b): the agent beta is on and the total
   *  is knowable before checkout (not DRVN Shipping). */
  agentOffers?: boolean;
  /** AG-7: why "Negotiate for me" is disabled right now, or null when it works. */
  agentRefusal?: string | null;
}) {
  const router = useRouter();
  const detailPath = returnPath ?? `/listings/${listingId}`;
  const idBase = useId();
  // Coming back from sign-in with `?action=offer` opens the dialog on first
  // render (initial state from props — no setState-in-effect); guarded on
  // isLoggedIn so a stale link can't put a signed-out visitor into a form
  // they can't submit.
  // DRVN Shipping is priced per address at checkout, and an offer fixes the
  // total when it is accepted: the server refuses offers on it, so nothing
  // here invites one (round 9, 6).
  const offerable = shippingMode !== "drvn";
  const [offerOpen, setOfferOpen] = useState(() => resumeAction === "offer" && isLoggedIn && offerable);
  // Which gated action a signed-out visitor reached for, if any.
  const [authIntent, setAuthIntent] = useState<AuthIntent | null>(null);
  const [offerState, setOfferState] = useState<CommerceState>({});
  const [offerPending, startOfferTransition] = useTransition();
  const [offerAmount, setOfferAmount] = useState("");
  // Read as every typed amount is ("$1,100", "1,100.50": src/lib/money.ts).
  // Nothing, and zero, are not an offer.
  const offerCents = readCents(offerAmount) || null;
  // Said under the field before anything is sent, as a counter-offer's is:
  // nothing typed is asked for an amount (the server's own sentence), text
  // that isn't an amount is told why, and so is an offer above the asking price.
  const offerFields = useFieldErrors({
    words: { amount: "Enter a valid offer amount." },
    check: () => {
      // Zero reads as an amount, and is no offer: it is asked for one.
      const problem = offerCents == null ? (whyNotMoney(offerAmount) ?? "Enter a valid offer amount.") : offerCents > priceCents ? OFFER_ABOVE_ASKING : null;
      return problem ? { amount: problem } : {};
    },
  });
  const [offerMessage, setOfferMessage] = useState("");
  const [offerMode, setOfferMode] = useState<"offer" | "agent">("offer");
  const offerIdentity = useRef<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Cart gets its own pending so "Buy now" doesn't flash "Processing…" while
  // a different button is the one working — and vice versa.
  const [cartPending, startCartTransition] = useTransition();
  const [cartState, setCartState] = useState<CommerceState | null>(null);

  // The sticky phone bar is tucked only while the page's own Buy now is
  // whole on screen, so one Buy now can always be pressed and the same
  // action never appears twice at once. It shows once the real controls
  // have scrolled up past the top, and also while Buy now is below the
  // screen's floor or cut by it (a phone's first view, under the photo and
  // the price). The floor is the top of the phone's bottom bar, which keeps
  // its room whether or not it has slid away. Starts hidden. Read on every
  // scroll, not by an IntersectionObserver: a jump from below the screen to
  // above it (the End key, a long fling) never crosses the screen, so an
  // observer never hears it. While the bar is up the page's own Buy now is
  // not drawn on a phone (`data-stood-down`), so a slice of it never shows
  // beside the bar: between the bar and the bottom bar, or over the bar's
  // top edge.
  const actionsRef = useRef<HTMLDivElement>(null);
  const [actionsInView, setActionsInView] = useState(true);

  useEffect(() => {
    const node = actionsRef.current;
    if (!node) return;
    const check = () => {
      const buyNow = node.querySelector<HTMLElement>("[data-buy-now]") ?? node;
      const floor = window.innerHeight - (document.querySelector<HTMLElement>("nav.bnav")?.offsetHeight ?? 0);
      setActionsInView(node.getBoundingClientRect().bottom > 0 && buyNow.getBoundingClientRect().bottom <= floor);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);

  // Strip `?action=` once so a refresh (or a shared link) doesn't reopen the
  // dialog forever. Ref-guarded — a pure side effect, no state involved.
  const strippedRef = useRef(false);
  useEffect(() => {
    if (strippedRef.current || resumeAction !== "offer" || !isLoggedIn || !offerable) return;
    strippedRef.current = true;
    window.history.replaceState(null, "", detailPath);
  }, [resumeAction, isLoggedIn, offerable, detailPath, router]);

  if (isOwn || !isActive) return null;

  /**
   * Actions that genuinely need an account explain themselves rather than
   * bouncing to /login. The dialog carries
   * `?next=/listings/<id>?action=<intent>` through sign-in, signup, OAuth and
   * onboarding, so the visitor lands back here mid-action.
   *
   * Buying is NOT one of them: a guest can buy a part and identifies
   * themselves with an email at checkout. Making an offer is, because a
   * negotiation has to stay attached to someone across counters, notifications
   * and a 72-hour expiry.
   */
  function guard(intent: AuthIntent, run: () => void) {
    if (!isLoggedIn) {
      setAuthIntent(intent);
      return;
    }
    run();
  }

  function runBuyNow() {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("listing_id", listingId);
      try {
        const result = await buyNow(fd);
        if (result?.error) setCartState(result);
      } catch (error) {
        unstable_rethrow(error);
        setCartState({ error: "Couldn't open checkout. Try again." });
      }
    });
  }

  function submitOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (offerPending) return;
    if (offerFields.refuses(event)) return;
    offerIdentity.current ??= crypto.randomUUID();
    const data = new FormData();
    data.set("offer_id", offerIdentity.current);
    data.set("listing_id", listingId);
    data.set("amount", offerAmount);
    data.set("message", offerMessage);
    setOfferState({});
    startOfferTransition(async () => {
      try {
        const result = await makeOffer({}, data);
        setOfferState(result);
        if (result.ok) {
          offerIdentity.current = null;
          setOfferAmount("");
          setOfferMessage("");
        }
      } catch (error) {
        unstable_rethrow(error);
        setOfferState({
          error: "Couldn't confirm your offer was sent. Your draft is still here; try again.",
        });
      }
    });
  }

  const buybarHidden = actionsInView || offerOpen;

  return (
    <div ref={actionsRef} className="mt-5 flex flex-col gap-2">
      {/* Buy now is the page's one black button; Add to cart and the offer
          sit side by side under it in grey. It stands down while the phone's
          buy bar is up: the bar's Buy now is the one to press then. */}
      <Button
        variant="live"
        size="l"
        loading={pending}
        pendingLabel="Processing…"
        onClick={runBuyNow}
        className="w-full"
        data-buy-now=""
        data-stood-down={buybarHidden ? undefined : "true"}
      >
        Buy now
      </Button>
      <div className={cx("grid gap-2", (myOffer || offerable) && "grid-cols-2")}>
        {cartState?.ok ? (
          <a href="/cart" className={buttonClass("default", "w-full")}>
            In cart ✓ — view cart
          </a>
        ) : (
          <Button
            className="w-full"
            loading={cartPending}
            pendingLabel="Adding…"
            disabled={pending}
            onClick={() =>
              startCartTransition(async () => {
                const fd = new FormData();
                fd.set("listing_id", listingId);
                try {
                  const result = await addToCart(fd);
                  setCartState(result);
                } catch {
                  setCartState({ error: "Couldn't add that just now — try again." });
                }
                // Refresh the shell so the cart badge count updates in place.
                // Cookie changes return the refreshed server UI with this action.
              })
            }
          >
            Add to cart
          </Button>
        )}
        {myOffer ? (
          // One live offer per part: point at it rather than offering a second.
          <ButtonLink href={`/offers/${myOffer.id}`} className="w-full">
            View offer
          </ButtonLink>
        ) : offerable ? (
          <Button onClick={() => guard("offer", () => setOfferOpen(true))} className="w-full">
            Make an offer
          </Button>
        ) : null}
      </div>
      {!myOffer && !offerable ? (
        <Note>Offers aren&apos;t taken on DRVN Shipping yet: its rate is worked out at checkout.</Note>
      ) : null}
      {myOffer ? (
        <Note>
          {myOffer.counterCents
            ? `The seller countered ${formatPrice(myOffer.counterCents)}.`
            : `You offered ${formatPrice(myOffer.amountCents)}.`}
        </Note>
      ) : null}
      {cartState?.error && (
        <FieldError aria-live="polite">
          {cartState.error}
        </FieldError>
      )}
      {/* No toast: the button turns into "In cart ✓ — view cart" and the
          bar's cart badge counts it; a toast said it a third time, over the
          dispatch terms. */}
      <PaymentModeNotice live={paymentsLive} />

      {/* Signed out: say why an account is needed before asking for one. */}
      <AuthIntentDialog
        open={authIntent !== null}
        onClose={() => setAuthIntent(null)}
        intent={authIntent ?? "offer"}
        returnPath={detailPath}
      />

      {/* Shared Dialog primitive: dialog role, Escape, focus trap, scroll
          lock. The amount input is a real <label> now — screen readers used
          to announce it as "edit text, blank". */}
      <Dialog open={offerOpen} onClose={() => setOfferOpen(false)} label="Make an offer">
        <DialogPanel>
          <div className="flex items-center gap-3">
            <DialogTitle className="!pr-0">Make an offer</DialogTitle>
            {agentOffers && <Badge>Beta</Badge>}
          </div>
          {agentOffers && (
            <FilterGroup ariaLabel="How to offer" className="!mb-0 !mt-4">
              <FilterButton pressed={offerMode === "offer"} onClick={() => setOfferMode("offer")}>
                Make an offer
              </FilterButton>
              <FilterButton
                pressed={offerMode === "agent"}
                onClick={() => setOfferMode("agent")}
                disabled={Boolean(agentRefusal)}
                aria-describedby={agentRefusal ? `${idBase}-agent-off` : undefined}
              >
                Negotiate for me
              </FilterButton>
              {agentRefusal && (
                <FieldHint as="span" id={`${idBase}-agent-off`} className="basis-full !mt-0">
                  {agentRefusal}
                </FieldHint>
              )}
            </FilterGroup>
          )}
          {agentOffers && offerMode === "agent" ? (
            <div className="mt-4">
              <NegotiateForMe
                listingId={listingId}
                priceCents={priceCents}
                shippingCents={shippingCents}
              />
            </div>
          ) : (
          <form {...offerFields.form} onSubmit={submitOffer} className="mt-4 flex flex-col gap-3">
            {/* The form's one amount, so the large money field, as the
                asking price and a counter-offer are (DESIGN.md). TextField
                wires the field-state classes so a rejected amount paints the
                control itself (tinted border), not just the error line. The
                hint says the range the page knows: the seller's minimum only
                when they chose to show it, and the asking price. */}
            <TextField
              id={`${idBase}-amount`}
              label="Your offer"
              money
              name="amount"
              required
              autoComplete="off"
              value={offerAmount}
              onChange={(event) => {
                setOfferAmount(event.target.value);
                if (offerState.error) setOfferState({});
              }}
              hint={`${
                offerFloorCents != null
                  ? `Offers accepted from ${formatPrice(offerFloorCents)}, up to the asking price of ${formatPrice(priceCents)}.`
                  : `Up to the asking price of ${formatPrice(priceCents)}.`
              } You get 3 offers on this part, counter-offers included. Each turn lasts 72 hours.`}
              error={offerFields.errors.amount ?? offerState.error}
              ok={offerState.ok}
            />
            <TextArea
              id={`${idBase}-message`}
              label="Message"
              optional
              name="message"
              rows={2}
              placeholder="Anything the seller should know"
              value={offerMessage}
              onChange={(event) => setOfferMessage(event.target.value)}
            />
            <DialogActions>
              {/* The dialog's own corner Close dismisses it; a second Close
                  beside Send read as a duplicate. */}
              <Button type="submit" variant="live" loading={offerPending} pendingLabel="Sending…" className="flex-1">
                {/* Says the amount it will send, once one is typed. */}
                {offerCents != null ? `Send offer of ${formatPrice(offerCents)}` : "Send offer"}
              </Button>
            </DialogActions>
          </form>
          )}
        </DialogPanel>
      </Dialog>

      {/* The phone's purchase bar (gone from 901px, with the phone's frame).
          Tucked away, and out of reach, while the page's own Buy now is
          whole on screen. */}
      <MobileActionBar
        label="Purchase"
        phone
        testId="buy-bar"
        tucked={buybarHidden}
        totalLabel="Asking"
        total={formatPrice(priceCents)}
        ship={deliveryLabel({ shipping_mode: shippingMode, shipping_cents: shippingCents })}
      >
        <Button variant="live" loading={pending} pendingLabel="Processing…" onClick={runBuyNow} className="min-w-0 flex-1">Buy now</Button>
        {/* R-audit-buybar: one live offer per part, here as in the page — a
            buyer who already has one is taken to it, never into a second. */}
        {myOffer ? (
          <ButtonLink
            href={`/offers/${myOffer.id}`}
            className="flex-none"
            aria-label={
              myOffer.counterCents
                ? `Seller countered ${formatPrice(myOffer.counterCents)} — view offer`
                : `You offered ${formatPrice(myOffer.amountCents)} — view offer`
            }
          >
            {myOffer.counterCents ? "Countered" : "Your offer"}
          </ButtonLink>
        ) : offerable ? (
          <Button onClick={() => guard("offer", () => setOfferOpen(true))} className="flex-none">
            Offer
          </Button>
        ) : null}
      </MobileActionBar>
    </div>
  );
}
