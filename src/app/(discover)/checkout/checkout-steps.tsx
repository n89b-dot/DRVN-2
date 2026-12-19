"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useState, useTransition } from "react";

import { AnimatePresence, motion } from "motion/react";

import {
  Block,
  Button,
  ButtonLink,
  Checkbox,
  FieldHint,
  FieldRow,
  FormStatus,
  HiddenField,
  PlainInput,
  RowList,
  RowMeta,
  RowTitle,
  SectionLabel,
  Select,
  Stepper,
  SummaryLine,
  TextField,
  TextLink,
  TileHead,
} from "@/components/ui";
import {
  AGE_CONFIRMATION_FIELD,
  AGE_CONFIRMATION_HINT,
  AGE_CONFIRMATION_LABEL,
  AGE_CONFIRMATION_VALUE,
} from "@/lib/age-confirmation";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { springs, transitions } from "@/lib/motion";
import { checkoutCart, startGuestCheckoutAgain, type CommerceState } from "@/features/commerce/actions";
import { checkoutTotals } from "@/features/commerce/checkout-totals";
import {
  quoteCartShipping,
  type CartShippingQuotes,
} from "@/features/commerce/shipping-quote-actions";
import type { CheckoutResume } from "@/lib/checkout-data";
import type { SavedCard } from "@/lib/payments/customers";
import { formatPrice } from "@/lib/payments/fee";
import { COUNTRIES, DEFAULT_COUNTRY_CODE, countryLabel } from "@/lib/geo/countries";
import { sameOrders } from "@/lib/same-orders";

import { PaymentConfirm } from "../cart/payment-confirm";
import { useReportCheckoutTotals } from "./checkout-totals-context";
import { SavedCardPay } from "./saved-card-pay";

/** One line of the order-summary review, shown again before payment so the
 *  buyer sees items + total together, not just an address confirmation. */
export type ReviewItem = { id: string; title: string; priceLabel: string };

/** Countries where a state/province/region is expected for delivery. */
const STATE_REQUIRED_COUNTRIES = new Set(["US", "CA", "AU"]);

type Address = {
  name: string;
  line1: string;
  line2: string;
  city: string;
  postcode: string;
  country: string;
  state: string;
  phone: string;
};

const BLANK_ADDRESS: Address = {
  name: "",
  line1: "",
  line2: "",
  city: "",
  postcode: "",
  country: DEFAULT_COUNTRY_CODE,
  state: "",
  phone: "",
};

/** What a set of rates was asked for: where it goes, and which parts. Rates
 *  for an address or a basket the form no longer holds are asked for again. */
function ratedFor(form: FormData, basketIds: string[]): string {
  const fields = ["ship_line1", "ship_line2", "ship_city", "ship_state", "ship_postcode", "ship_country"];
  return JSON.stringify([fields.map((field) => String(form.get(field) ?? "").trim()), basketIds]);
}

/**
 * P21 — the checkout, lululemon-shaped: 1 Shipping → 2 Payment, a completed
 * step collapsing to a summary line with a Change link. The address submit is
 * what creates the orders + PaymentIntent. Retries (and, OS-W17, a reload)
 * resume that request's original basket, address and service. Submitting
 * changed details — Edit address, another service, a changed cart — releases
 * the buyer's own hold and starts the checkout again with what they chose.
 * A guest's held checkout keeps its details; Start again is how they change.
 *
 * Second review, finding 5: the payment is shown only on a page drawn for the
 * same orders. When the page has moved on to another basket (a part added in
 * another tab), this goes to the payment's own checkout first.
 */
export function CheckoutSteps({
  idempotencyKey,
  needsEmail = false,
  allowsCollection: pageAllowsCollection,
  mixedFulfilment: pageMixedFulfilment = false,
  items: pageItems,
  subtotalLabel,
  shippingLabel,
  total,
  savedCards,
  action = checkoutCart,
  orderId,
  guestOrderId,
  orderIds,
  linked = false,
  drvnListings: pageRatedListings = [],
  totalsBase: pageTotalsBase,
  priceNote,
  fromCart = true,
  resume = null,
  bindBasket = false,
}: {
  idempotencyKey: string;
  /** OS-W17 (N85): the details an in-flight checkout was started with, so a
   *  reload resumes it with one press (cart checkout, signed in). */
  resume?: CheckoutResume | null;
  /** Signed-out checkout: collect the email the order confirmation goes to. */
  needsEmail?: boolean;
  allowsCollection: boolean;
  /** Basket mixes collection-capable and shipping-only listings, so the
   *  single is_collection flag can't cover it — explain why the checkbox
   *  below isn't offered instead of just omitting it. */
  mixedFulfilment?: boolean;
  /** Line items for the pre-payment review — optional so callers that don't
   *  have a full cart breakdown (e.g. a single reserved order) still work. */
  items?: ReviewItem[];
  /** Cart checkout (review finding 10): the form carries the parts shown,
   *  and the checkout buys those only — never a part added since. */
  bindBasket?: boolean;
  subtotalLabel?: string;
  shippingLabel?: string;
  total: string;
  savedCards: SavedCard[];
  /** Defaults to cart checkout; a reserved order passes its own action. */
  action?: (prev: CommerceState, formData: FormData) => Promise<CommerceState>;
  /** A reserved order to pay (accepted offer), or, for cart checkout, the
   *  order "Finish checkout" resumes on a device without its key (OS-W17). */
  orderId?: string;
  /** A guest's held checkout, by one of its orders: its saved details are
   *  shown and sent as they are. */
  guestOrderId?: string;
  /** Every order the page is drawn for, when its basket is already held. */
  orderIds?: string[];
  /** The page's address names those orders, so it can't turn into another. */
  linked?: boolean;
  /** DRVN-Shipping lines (0053): the address submit first fetches live rates
   *  for these, and payment waits for a service selection. */
  drvnListings?: { id: string; title: string }[];
  /** The basket's goods and flat shipping in cents. With it, every total
   *  shown comes from `checkoutTotals` (RR-10); without it (a single
   *  reserved order) `total` is shown until the payment's amount is known. */
  totalsBase?: { goodsCents: number; flatShippingCents: number };
  /** Who set the agreed price, when an agent did (PRD AG-4): shown with the
   *  totals, right before payment. The caller derives it from the offer's
   *  recorded rounds (agentPriceLine); cart checkout has none. */
  priceNote?: string | null;
  /** The order came from the cart, so the review offers "Edit cart". An
   *  accepted offer's order never was in the cart. */
  fromCart?: boolean;
}) {
  const [state, formAction, pending] = useActionState<CommerceState, FormData>(async (previous, data) => {
    try {
      return await action(previous, data);
    } catch (error) {
      unstable_rethrow(error);
      return { error: "We couldn't confirm checkout. Your details are still here. Retry with the same details so we can check the existing payment request." };
    }
  }, {});
  // Controlled fields must not replace what was typed before hydration
  // (see useHydrated): they stay disabled until the page is live.
  const ready = useHydrated();
  const router = useRouter();
  const locked = guestOrderId && resume ? resume.shipping : null;
  const [collectionChoice, setCollection] = useState(() => resume?.shipping.isCollection ?? false);
  const collection = locked?.isCollection ?? collectionChoice;
  const [editingAddress, setEditingAddress] = useState(false);
  // Kept in state (not just read at submit time) so "Change" re-renders the
  // form pre-filled via defaultValue/value below, instead of resetting it —
  // the old version only remembered {name, line1, city} and lost everything
  // else on every edit.
  const [address, setAddress] = useState<Address>(() =>
    resume && !resume.shipping.isCollection
      ? {
          name: resume.shipping.name,
          line1: resume.shipping.line1,
          line2: resume.shipping.line2 ?? "",
          city: resume.shipping.city,
          postcode: resume.shipping.postcode,
          country: resume.shipping.country || DEFAULT_COUNTRY_CODE,
          state: resume.shipping.state ?? "",
          phone: resume.shipping.phone ?? "",
        }
      : resume
        ? { ...BLANK_ADDRESS, name: resume.shipping.name, phone: resume.shipping.phone ?? "" }
        : BLANK_ADDRESS
  );
  // Held in state for the same reason the address is: "Change" must re-render
  // the form filled in, not blank.
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState(false);
  // Kept across "Change address", which remounts the form.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const errorId = useId();

  // DRVN Shipping (0053): the address submit fetches rates first; payment
  // waits for a service pick. Rates are server-held — the radios carry only
  // opaque quote ids.
  const [rates, ratesAction, ratesPending] = useActionState<CartShippingQuotes & { ratedFor?: string }, FormData>(
    async (previous, data) => {
      try {
        const next = await quoteCartShipping(previous, data);
        const basket = next.basket ?? previous.basket;
        return { ...next, basket, ratedFor: ratedFor(data, basket?.lines.map((line) => line.id) ?? []) };
      } catch (error) {
        unstable_rethrow(error);
        return {
          groups: [],
          basket: previous.basket,
          error: "Couldn't fetch shipping rates. Your address is still here; try again.",
        };
      }
    },
    { groups: [] }
  );

  // Second review, finding 5. `payment` is the one this page may show or is
  // on its way to; one left over from a checkout this page is no longer for
  // (restarted since, under its own address) is neither.
  const onItsPage =
    state.payment !== undefined &&
    (!bindBasket || (state.payment.breakdown !== undefined && sameOrders(state.payment.orderIds, orderIds)));
  const payment = state.payment && (onItsPage || !linked) ? state.payment : null;
  const payable = onItsPage ? payment : null;
  const paymentHref =
    payment && !payable ? `/checkout?${needsEmail ? "guestOrder" : "order"}=${payment.orderIds[0]}` : null;
  useEffect(() => {
    if (paymentHref) router.replace(paymentHref, { scroll: false });
  }, [paymentHref, router]);

  // Second review, finding 7: asking for rates also reads the basket again.
  // A part that dropped out leaves the form, the totals and every summary.
  const basket = !payment && !resume ? (rates.basket ?? null) : null;
  const items = basket
    ? basket.lines.map((line) => ({ id: line.id, title: line.title, priceLabel: formatPrice(line.priceCents) }))
    : pageItems;
  const removed = basket ? (pageItems ?? []).filter((item) => !basket.lines.some((line) => line.id === item.id)) : [];
  const nothingLeft = basket?.lines.length === 0;
  const allowsCollection = basket?.allowsCollection ?? pageAllowsCollection;
  const mixedFulfilment = basket?.mixedFulfilment ?? pageMixedFulfilment;
  const drvnListings = basket?.drvnLines ?? pageRatedListings;
  const totalsBase = basket
    ? { goodsCents: basket.goodsCents, flatShippingCents: basket.shippingCents }
    : pageTotalsBase;
  const [pickedQuotes, setPickedQuotes] = useState<Record<string, string>>({});
  const needsRates = drvnListings.length > 0 && !collection;
  const ratesReady = rates.groups.length > 0;
  const chosenFor = (listingId: string): string | undefined => {
    const group = rates.groups.find((g) => g.listingId === listingId);
    if (!group?.options.length) return undefined;
    const picked = pickedQuotes[listingId];
    return picked && group.options.some((o) => o.quoteId === picked)
      ? picked
      : group.options[0].quoteId;
  };
  const selectedShippingCents = rates.groups.reduce((sum, group) => {
    const chosen = chosenFor(group.listingId);
    const option = group.options.find((o) => o.quoteId === chosen);
    return sum + (option?.amountCents ?? 0);
  }, 0);
  // RR-10: one totals model. Before admission, an estimate from what the
  // server will charge; after, the amount of the payment it created.
  const admittedCents = payment?.amountCents ?? null;
  // OS-W17 (N485): once the server has reserved the basket, its own figures
  // describe this payment — not the cart as it was when the page loaded.
  const breakdown = payment?.breakdown;
  const admittedGoodsCents = breakdown?.goodsCents ?? null;
  const selectedQuoteCents = needsRates && ratesReady ? selectedShippingCents : null;
  const totals = totalsBase
    ? checkoutTotals({
        ...totalsBase,
        quotedLines: drvnListings.length,
        collection,
        selectedQuoteCents,
        admittedCents,
        admittedGoodsCents,
      })
    : null;
  const liveTotal = totals?.total ?? (admittedCents != null ? formatPrice(admittedCents) : total);
  const shownShipping = totals?.shipping ?? shippingLabel;
  useReportCheckoutTotals({ collection, selectedQuoteCents, basket, payment });
  // A cart's payment always names its own parts (`onItsPage`); `items` is an
  // accepted offer's one part.
  const reviewItems = breakdown
    ? breakdown.lines.map((line) => ({ id: line.id, title: line.title, priceLabel: formatPrice(line.priceCents) }))
    : items;
  const reviewSubtotal = breakdown ? formatPrice(breakdown.goodsCents) : subtotalLabel;
  // The resumed attempt's frozen services, for lines this form isn't
  // re-rating — so resuming submits exactly what the payment was made for.
  const resumedQuotes = Object.entries(resume?.quoteIds ?? {}).filter(
    ([listingId]) => !needsRates || !rates.groups.some((group) => group.listingId === listingId)
  );

  const stateRequired = STATE_REQUIRED_COUNTRIES.has(address.country);
  const paymentStep = payable !== null && !editingAddress;

  // The address is only fully readable once "Change" has been through the
  // form at least once (saved) — before that, and while collecting in
  // person, there's nothing to format as a delivery address.
  const addressLines = [
    address.line1,
    address.line2,
    [address.city, address.state].filter(Boolean).join(" "),
    address.postcode,
    countryLabel(address.country),
  ].filter(Boolean);

  // Where the buyer is, at the top of the step's first block: the two steps
  // on one line, a tick once Shipping is done and the current one in ink.
  const steps = (
    <Stepper
      flow="row"
      label="Checkout progress"
      steps={[
        { label: "Shipping", state: paymentStep ? "done" : "now" },
        { label: "Payment", state: paymentStep ? "now" : "todo" },
      ]}
    />
  );

  return (
    <div className="grid gap-4">

      {/* Address form ↔ payment review is the app's largest single content
          swap; the crossfade keeps it reading as one continuous flow rather
          than a page replacement. `mode="wait"` so the two compositions
          never overlap; the fast exit keeps checkout feeling immediate. */}
      <AnimatePresence mode="wait" initial={false}>
      {paymentStep ? (
        <motion.div
          key="review"
          className="grid gap-4"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0, transition: { ...springs.spatial, opacity: transitions.standard } }}
          exit={{ opacity: 0, transition: transitions.fast }}
        >
          {/* Review is two conceptual blocks, each with exactly ONE edit
              affordance (SYS-11): Delivery & contact → Edit reopens the
              address form (every field retained); Items → Edit cart. The
              previous anatomy scattered four identical "Change" controls,
              three of which did the same thing. */}
          <Block className="grid gap-3">
            {steps}
            <TileHead label={<>Delivery &amp; contact</>} end={guestOrderId ? <StartAgain orderId={guestOrderId} /> : <TextLink onClick={() => setEditingAddress(true)} className="shrink-0">
                Edit
              </TextLink>} />
            <div>
              <SectionLabel className="block">
                {collection ? "Collection" : "Delivery address"}
              </SectionLabel>
              <RowMeta as="span" className="block">
                {collection ? (
                  "Collecting in person — no delivery address needed"
                ) : saved && addressLines.length ? (
                  <>
                    {address.name}
                    <br />
                    {addressLines.join(", ")}
                  </>
                ) : (
                  "Address saved"
                )}
              </RowMeta>
            </div>
            {needsEmail && email && (
              <div>
                <SectionLabel className="block">Confirmation to</SectionLabel>
                <RowMeta as="span" className="block truncate">{email}</RowMeta>
              </div>
            )}
          </Block>

          {/* Items + the money, immediately before the payment element, so
              the buyer sees the whole commitment in one place before paying. */}
          <Block className="grid gap-3">
            <TileHead label="Items" end={fromCart ? <TextLink href="/cart" className="shrink-0">
                Edit cart
              </TextLink> : undefined} />

            {breakdown?.skipped && breakdown.skipped.length > 0 && (
              <FieldHint>
                No longer available, so not in this payment: {breakdown.skipped.join(", ")}.
              </FieldHint>
            )}
            {/* Walk-through issue 2: a part the buyer's other checkout holds
                is finished there, never paid for twice. */}
            {breakdown?.held && breakdown.held.length > 0 && (
              <FieldHint>
                Already in your other checkout, so not in this payment: {breakdown.held.join(", ")}. Finish it from
                your cart.
              </FieldHint>
            )}

            {reviewItems && reviewItems.length > 0 && (
              <RowList>
                {reviewItems.map((item) => (
                  <div key={item.id} className="flex items-baseline justify-between gap-3">
                    <RowTitle as="span" className="min-w-0 truncate">{item.title}</RowTitle>
                    <b className="shrink-0">{item.priceLabel}</b>
                  </div>
                ))}
              </RowList>
            )}

            {(reviewSubtotal || shownShipping) && (
              <div>
                {reviewSubtotal && (
                  <SummaryLine label="Subtotal" value={reviewSubtotal} />
                )}
                {shownShipping && (totals || !collection) && (
                  <SummaryLine label="Shipping" value={shownShipping} />
                )}
                <SummaryLine total label="Total" value={liveTotal} />
              </div>
            )}
            {priceNote && <RowMeta>{priceNote}</RowMeta>}
          </Block>

          <Block>
            {savedCards.length > 0 ? (
              <SavedCardPay
                savedCards={savedCards}
                clientSecret={payable.clientSecret}
                orderIds={payable.orderIds}
                total={liveTotal}
              />
            ) : (
              <PaymentConfirm
                clientSecret={payable.clientSecret}
                orderIds={payable.orderIds}
                total={liveTotal}
                // Saving a card needs an account to keep it on; a guest who
                // ticked it was sent to /login before being charged.
                canSaveCard={!needsEmail}
              />
            )}
          </Block>
        </motion.div>
      ) : (
        <motion.div
          key="address"
          className="grid gap-4"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0, transition: { ...springs.spatial, opacity: transitions.standard } }}
          exit={{ opacity: 0, transition: transitions.fast }}
        >
          {/* The steps in a block of their own, above the form's, as drawn. */}
          <Block>{steps}</Block>
          <Block
            as="form"
            action={(fd) => {
              // Every field, not just the three the summary line shows — so
              // pressing Change again re-renders the form fully pre-filled
              // instead of blank.
              setAddress({
                name: String(fd.get("ship_name") ?? ""),
                line1: String(fd.get("ship_line1") ?? ""),
                line2: String(fd.get("ship_line2") ?? ""),
                city: String(fd.get("ship_city") ?? ""),
                postcode: String(fd.get("ship_postcode") ?? ""),
                country: String(fd.get("ship_country") ?? DEFAULT_COUNTRY_CODE),
                state: String(fd.get("ship_state") ?? ""),
                phone: String(fd.get("ship_phone") ?? ""),
              });
              if (needsEmail) setEmail(String(fd.get("email") ?? ""));
              setSaved(true);
              // First submit with DRVN-Shipping lines fetches rates for this
              // address; the follow-up submit (radios now in the form) pays.
              // A re-opened address form re-fetches — rates are address-bound
              // (the server checks the destination fingerprint regardless),
              // and so does an address or basket they weren't asked for.
              const current = ratedFor(fd, fd.getAll("basket_id").map(String));
              if (needsRates && (!ratesReady || editingAddress || rates.ratedFor !== current)) {
                setEditingAddress(false);
                ratesAction(fd);
                return;
              }
              setEditingAddress(false);
              formAction(fd);
            }}
              className="grid gap-4"
          >
          <fieldset disabled={!ready} className="contents">
          <HiddenField name="idempotency_key" value={idempotencyKey} />
          {orderId && <HiddenField name="order_id" value={orderId} />}
          {guestOrderId && <HiddenField name="guest_order" value={guestOrderId} />}
          {bindBasket && items?.map((item) => <HiddenField key={item.id} name="basket_id" value={item.id} />)}
          {resumedQuotes.map(([listingId, quoteId]) => (
            <HiddenField key={listingId} name={`quote_${listingId}`} value={quoteId} />
          ))}

          {resume && !payment && (
            <FieldHint>
              {locked
                ? "You started this checkout earlier, and its parts are held for you. Continue to pick up the same payment. To change how it gets to you, start again."
                : "You started this checkout earlier, and its parts are held for you. Continue with these details to pick up the same payment; change them and it starts again."}
            </FieldHint>
          )}

          {/* Guest checkout: one field, and it's the one a receipt needs
              anyway. No password, no signup step — the emailed link that
              follows is what proves the address and sets the account up. */}
          {needsEmail && (
            <fieldset className="fieldset">
              <SectionLabel
                as="legend"
                variant="heading"
              >Where to send it</SectionLabel>
              <TextField
                id="checkout-email"
                label="Email"
                name="email"
                type="email"
                className="!max-w-none"
                required
                autoComplete="email"
                placeholder="you@somewhere"
                defaultValue={email}
                onChange={(event) => setEmail(event.target.value)}
                hint={
                  <>
                    Your receipt, dispatch updates and a link to track the order. No password
                    needed — and no account to create first.{" "}
                    <TextLink href={`/login?next=${encodeURIComponent("/checkout")}`}>
                      Already have an account?
                    </TextLink>
                  </>
                }
              />
              {/* R69-age: asked before the order email; the action checks it. */}
              <Checkbox
                id="checkout-age"
                name={AGE_CONFIRMATION_FIELD}
                value={AGE_CONFIRMATION_VALUE}
                required
                checked={ageConfirmed}
                onChange={(event) => setAgeConfirmed(event.target.checked)}
                label={AGE_CONFIRMATION_LABEL}
                hint={AGE_CONFIRMATION_HINT}
              />
            </fieldset>
          )}

          {/* Kept manual: the shared Checkbox renders its label at text-body
              inside a min-h-10 block target — this one is deliberately a
              compact text-label inline row, so converting would change the
              rendered label size and hit-target. */}
          {!locked && allowsCollection && (
            <label className="flex items-center gap-2 text-label">
              <PlainInput type="checkbox" name="is_collection" checked={collection} onChange={(event) => setCollection(event.target.checked)} />
              Collecting in person — no delivery address needed
            </label>
          )}

          {!locked && !allowsCollection && mixedFulfilment && (
            <FieldHint>
              Collection isn&apos;t available for baskets that mix collection and shipping-only
              parts — buy the collection items separately if you&apos;d rather pick them up.
            </FieldHint>
          )}

          {/* Second review, finding 8: a guest's held checkout shows the
              choice it was made with and sends exactly that. */}
          {locked && guestOrderId && (
            <div className="grid gap-2">
              <SectionLabel variant="heading">{collection ? "Collection" : "Where it ships"}</SectionLabel>
              <RowMeta as="span" className="block">
                {collection ? (
                  "Collecting in person — no delivery address needed"
                ) : (
                  <>
                    {locked.name}
                    <br />
                    {[
                      locked.line1,
                      locked.line2,
                      [locked.city, locked.state].filter(Boolean).join(" "),
                      locked.postcode,
                      countryLabel(locked.country),
                    ].filter(Boolean).join(", ")}
                  </>
                )}
              </RowMeta>
              <StartAgain orderId={guestOrderId} />
              {collection && <HiddenField name="is_collection" value="on" />}
              <HiddenField name="ship_name" value={locked.name} />
              <HiddenField name="ship_line1" value={locked.line1} />
              <HiddenField name="ship_line2" value={locked.line2 ?? ""} />
              <HiddenField name="ship_city" value={locked.city} />
              <HiddenField name="ship_postcode" value={locked.postcode} />
              <HiddenField name="ship_country" value={locked.country} />
              <HiddenField name="ship_state" value={locked.state ?? ""} />
              <HiddenField name="ship_phone" value={locked.phone ?? ""} />
            </div>
          )}

          {!locked && <fieldset className="fieldset">
            <SectionLabel as="legend" variant="heading">
              {collection ? "Who's collecting" : "Where it ships"}
            </SectionLabel>

            <TextField
              id="checkout-ship-name"
              label="Name"
              name="ship_name"
              className="!max-w-none"
              required
              autoComplete="name"
              defaultValue={address.name}
            />

            {!collection && (
              <>
                <TextField
                  id="checkout-ship-line1"
                  label="Address"
                  name="ship_line1"
                  className="!max-w-none"
                  required
                  autoComplete="address-line1"
                  defaultValue={address.line1}
                />
                <TextField
                  id="checkout-ship-line2"
                  label="Address line 2"
                  optional
                  name="ship_line2"
                  className="!max-w-none"
                  autoComplete="address-line2"
                  defaultValue={address.line2}
                />
                <FieldRow>
                  <TextField
                    id="checkout-ship-city"
                    label="City"
                    name="ship_city"
                    className="!max-w-none"
                    required
                    autoComplete="address-level2"
                    defaultValue={address.city}
                  />
                  <TextField
                    id="checkout-ship-postcode"
                    label="Postcode"
                    name="ship_postcode"
                    className="!max-w-none"
                    required
                    autoComplete="postal-code"
                    defaultValue={address.postcode}
                  />
                </FieldRow>
                <FieldRow>
                  {/* The country SUBMITS from this state-bound hidden input,
                      not the select: React's post-action form reset reverts a
                      select to its first option without a re-sync render, so
                      a rates submit followed by the payment submit would
                      silently send a different country than was quoted (the
                      destination-fingerprint check then refuses the quote).
                      Browser resets never touch hidden inputs. */}
                  <HiddenField name="ship_country" value={address.country} />
                  <Select
                    id="checkout-ship-country"
                    label="Country"
                    className="!max-w-none"
                    required
                    autoComplete="country"
                    // Remount after each rates fetch so the visible selection
                    // re-syncs to state after the post-action form reset.
                    key={`country-${rates.groups.length}`}
                    value={address.country}
                    onChange={(event) =>
                      setAddress((prev) => ({ ...prev, country: event.target.value }))
                    }
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <TextField
                    id="checkout-ship-state"
                    label="State / province / region"
                    optional={!stateRequired}
                    name="ship_state"
                    className="!max-w-none"
                    required={stateRequired}
                    autoComplete="address-level1"
                    defaultValue={address.state}
                    hint={
                      stateRequired
                        ? "Required for delivery to this country."
                        : "Add it if your address uses one."
                    }
                  />
                </FieldRow>
              </>
            )}

            <TextField
              id="checkout-ship-phone"
              label="Phone"
              optional
              name="ship_phone"
              className="!max-w-none"
              autoComplete="tel"
              defaultValue={address.phone}
            />
          </fieldset>}

          {needsRates && ratesReady && (
            <fieldset className="grid gap-4 border-0 p-0">
              <SectionLabel
                as="legend"
                variant="heading"
                className="mb-1"
              >Shipping service</SectionLabel>
              {rates.groups.map((group) => {
                const chosen = chosenFor(group.listingId);
                return (
                  <div key={group.listingId} className="grid gap-2">
                    {rates.groups.length > 1 && (
                      <span className="block truncate font-medium text-label">{group.title}</span>
                    )}
                    {group.options.map((option) => (
                      <label
                        key={option.quoteId}
                        className="flex items-center justify-between gap-3 text-label"
                      >
                        <span className="flex items-center gap-2">
                          <PlainInput type="radio" name={`quote_${group.listingId}`} value={option.quoteId} checked={chosen === option.quoteId} onChange={() =>
                              setPickedQuotes((prev) => ({
                                ...prev,
                                [group.listingId]: option.quoteId,
                              }))
                            } />
                          {option.serviceLabel}
                          {option.estDeliveryDays != null && (
                            <span className="text-ink-3">
                              · ~{option.estDeliveryDays} day
                              {option.estDeliveryDays === 1 ? "" : "s"}
                            </span>
                          )}
                        </span>
                        <b className="shrink-0">{formatPrice(option.amountCents)}</b>
                      </label>
                    ))}
                  </div>
                );
              })}
              <FieldHint>
                Live carrier rates for your address. Changing the address re-fetches them.
              </FieldHint>
            </fieldset>
          )}

          {removed.length > 0 && (
            <FieldHint role="status">
              No longer in this checkout: {removed.map((item) => item.title).join(", ")}.{" "}
              {nothingLeft ? "Nothing is left to buy here, and nothing was charged." : "Check the total, then continue."}
            </FieldHint>
          )}

          {nothingLeft ? (
            <ButtonLink href="/cart" variant="live" className="w-full">
              Back to cart
            </ButtonLink>
          ) : (
          <Button
            type="submit"
            variant="live"
            disabled={pending || ratesPending || paymentHref !== null}
            className="w-full"
          >
            {pending || ratesPending
              ? "Saving…"
              : paymentHref
              ? "Opening your payment…"
              : needsRates && !ratesReady
                ? "Get shipping rates"
                : `Continue to payment${needsRates && ratesReady ? ` — ${liveTotal}` : ""}`}
          </Button>
          )}

          {paymentHref && (
            <FieldHint>
              Your parts are held. If your payment doesn&apos;t open,{" "}
              <TextLink href={paymentHref}>open this checkout</TextLink>.
            </FieldHint>
          )}

          <FormStatus id={errorId} role="alert">
            {state.error ?? rates.error}
          </FormStatus>
          </fieldset>
          </Block>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}

/** A guest's way to change a held checkout: let it go, and check out again. */
function StartAgain({ orderId }: { orderId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <Button
        type="button"
        variant="quiet"
        loading={pending}
        pendingLabel="Starting again…"
        onClick={() =>
          startTransition(async () => {
            try {
              setError((await startGuestCheckoutAgain(orderId)).error);
            } catch (cause) {
              unstable_rethrow(cause);
              setError("We couldn't start this checkout again. It is still held for you; try again.");
            }
          })
        }
      >
        Start again
      </Button>
      <FormStatus role="alert">{error}</FormStatus>
    </div>
  );
}
