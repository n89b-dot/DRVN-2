import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { LiveDim } from "@/components/livesheet";
import {
  Alert,
  Badge,
  Block,
  ButtonLink,
  Deck,
  Disclosure,
  Foot,
  Media,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  Statement,
  PhotoGrid,
  PhotoSet,
  PhotoTile,
  RatingStars,
  RowList,
  RowMeta,
  RowTitle,
  SectionLabel,
  SellingNav,
  SummaryLine,
  TextLink,
  TileHead,
} from "@/components/ui";
import {
  ConditionSummary,
  conditionSummaryDraws,
  type ConditionSnapshot,
} from "@/components/condition-summary";
import {
  DISPUTE_CATEGORIES,
  DISPUTE_WINDOW_DAYS,
  ESCALATION_CLOSES_DAYS,
  REFUND_OFFER_HOURS,
  SELLER_RESPONSE_DAYS,
  disputeCategoriesFor,
} from "@/features/commerce/disputes";
import { addBusinessDays } from "@/lib/domain/business-days";
import { pickupHandoffState } from "@/lib/domain/pickup-handoff";
import { returnUnderWay } from "@/lib/domain/return-policy";
import { fitmentLabel, readCommercialSnapshot } from "@/features/commerce/snapshot";
import { signEvidenceUrls } from "@/lib/evidence-urls";
import { FINISH_CHECKOUT, finishCheckoutHref } from "@/lib/finish-checkout";
import { dayIn, dayTimeIn } from "@/lib/format";
import { readerTimeZone } from "@/lib/viewer-timezone-server";
import { formatPrice } from "@/lib/payments/fee";
import { adjustmentsByOrder } from "@/lib/payments/adjustments";
import { orderCarry, readSellerCarry } from "@/lib/payments/carry";
import { sellerProceeds } from "@/lib/payments/proceeds";
import { lateCaptureState } from "@/lib/payments/order-refund-state";
import { countryLabel } from "@/lib/geo/countries";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { markNotificationsReadForPage } from "@/lib/notifications-read";

import { ReviewForm } from "../review-form";
import { UNPROVEN_BUYER_REVIEW_MESSAGE } from "@/features/commerce/review-refusal";
import { isLate } from "../next-action";
import { ordersListHref } from "../list-link";
import { OrderNext, StatusChip, orderSteps } from "@/components/commerce";
import { buttonClass } from "@/components/ui";
import {
  AcceptRefundButton,
  CloseDisputeButton,
  DisputeEvidenceForm,
  EscalateDisputeButton,
  ReportProblemForm,
} from "./disputes";
import { deliveryState } from "./delivery-state";
import { partsTitle, sellerReturnState, shopReturnState } from "./order-parts";
import { orderTop, returnRefundNote, returnStateWord } from "./order-top";
import { RefundOfferDialog } from "./refund-offer-dialog";
import { CancelOrder } from "@/features/commerce/cancel-order";
import { DispatchForm, ReceivedButton } from "./fulfilment";
import { BuyLabelPanel, LabelReadyPanel } from "./shipping-controls";
import { AddToCar } from "@/features/commerce/add-to-car";
import { ADD_TO_CAR_SHOWN } from "@/features/commerce/add-to-car-shown";
import { cameBack, ITEM_RETURNS_SELECT } from "@/features/commerce/came-back";
import { orderCars } from "@/lib/cars/order";
import {
  PickupPassPanel,
  ReadyForPickupButton,
  RedeemPickupForm,
} from "./pickup-controls";
import {
  ProposeReturnForm,
  RequestShopReturnForm,
  ReturnInspectionPanel,
  ReturnShippingPanel,
  ShopReturnApprovalPanel,
} from "./return-controls";
import { reportError } from "@/lib/monitoring";
import { ORDER_PARTY_SELECT } from "@/lib/order-columns";
import { carTitle } from "@/lib/vehicles/label";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return { title: `Order ${id.slice(0, 8)} - DRVN` };
}

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ placed?: string; skipped?: string; processing?: string; state?: string; status?: string; page?: string }>;
}) {
  const { id } = await params;
  const { placed, skipped, processing, state: listState, status: listStatus, page: listPage } = await searchParams;
  // Every date and deadline below is in the reader's zone (UTC, said so, before it is known).
  const zone = await readerTimeZone();

  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  // RLS restricts orders to their participants, so a miss here is either a bad
  // id or someone else's order — both are a 404 from this user's point of view.
  // So is an id that isn't one at all (a mistyped or shortened link): the
  // query would error on it, and that isn't "something went wrong".
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  // The party columns only: the buyer's delivery details come from
  // order_delivery_details below, which keeps them from the seller until the
  // order is paid (20261220170000).
  const { data: order, error } = await supabase
    .from("orders")
    .select(ORDER_PARTY_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    reportError("[orders] failed to load order", { id, error });
    throw new Error("Could not load this order");
  }
  if (!order) notFound();

  const isBuyer = order.buyer_id === user.id;
  const isSeller = order.seller_id === user.id;
  if (!isBuyer && !isSeller) notFound();
  // The way back to the list (the breadcrumb and the foot): the side this
  // order is on, with the state and page the list was showing when it was
  // opened from there.
  const backToList = ordersListHref(isBuyer ? "purchases" : "sales", { state: listState, status: listStatus, page: listPage });
  const reportClosesAt = order.delivered_at
    ? new Date(new Date(order.delivered_at).getTime() + DISPUTE_WINDOW_DAYS * 86_400_000)
    : null;
  // Computed here, not in JSX — `new Date()`, the purity lint's house pattern.
  const reportWindowClosed = Boolean(reportClosesAt && reportClosesAt.getTime() < new Date().getTime());

  // N6 (20261107210300): "item never arrived" on an order not yet dispatched
  // (or, for collection, not yet handed over) opens at the latest delivery
  // date — or the availability deadline — frozen at purchase, for 30 days.
  // open_order_dispute re-checks it all.
  const notReceivedOpensAt = order.is_collection
    ? (order.available_by ? new Date(order.available_by) : null)
    : order.deliver_by
      ? new Date(order.deliver_by)
      : null;
  const notReceivedClosesAt = notReceivedOpensAt
    ? new Date(notReceivedOpensAt.getTime() + DISPUTE_WINDOW_DAYS * 86_400_000)
    : null;
  const nowMs = new Date().getTime();
  const notReceivedOpen = Boolean(
    notReceivedOpensAt &&
      notReceivedClosesAt &&
      nowMs >= notReceivedOpensAt.getTime() &&
      nowMs <= notReceivedClosesAt.getTime(),
  );

  const counterpartyId = isBuyer ? order.seller_id : order.buyer_id;
  // C-1, parked for launch (add-to-car-shown.ts): when it is shown, the
  // buyer's own cars are offered only once the part has arrived.
  const canAddToCar = ADD_TO_CAR_SHOWN && isBuyer && ["delivered", "completed"].includes(order.status);
  // Shipments (0052) — the authoritative movement record. Admin client
  // because label_reference is deliberately not client-readable; the page
  // has already proven the viewer is a participant, and only the seller's
  // branch renders the label.
  const adminForShipping = createAdminClient();

  // Round 1: every read that needs only the order and the viewer, at once.
  const [
    { data: items, error: itemsError },
    { data: counterparty },
    { data: reviews },
    { data: payment },
    { data: evidence },
    sellerAdjustments,
    { data: allShipments },
    { data: orderReturns },
    { data: garageRows },
    { data: buyerProfile },
    { data: originOffer },
    ,
    { data: buyerReviewable },
    delivery,
    returnRule,
  ] = await Promise.all([
    supabase.from("order_items").select(`*, ${ITEM_RETURNS_SELECT}`).eq("order_id", id),
    counterpartyId
      ? supabase
          .from("profiles")
          .select("id, display_name, username, avatar_url")
          .eq("id", counterpartyId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("reviews")
      .select("order_id, reviewer_id, rating")
      .eq("order_id", id),
    supabase
      .from("payments")
      .select("status, provider, provider_reference, refunded_cents")
      .eq("order_id", id)
      .maybeSingle(),
    // RLS: participants only ("participants read dispute evidence", 0024).
    supabase
      .from("dispute_evidence")
      .select("id, uploader_id, url, storage_path, note, created_at")
      .eq("order_id", id)
      .order("created_at"),
    // The seller's label costs come off their payout. Null = unreadable.
    isSeller ? adjustmentsByOrder(supabase, [id]) : Promise.resolve(new Map<string, number>()),
    adminForShipping.from("shipments").select("*").eq("order_id", id).order("created_at"),
    // Returns (0055): RLS scopes to participants; terminal-but-informative
    // states still render as history.
    supabase
      .from("returns")
      .select("*")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    canAddToCar
      ? supabase.from("cars").select("id, year, make, model, created_at").eq("owner_id", user.id)
      : Promise.resolve({ data: [] }),
    canAddToCar
      ? supabase.from("profiles").select("main_car_id").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    // The offer this order came from — a real column since 0034, so an
    // order can name its negotiation without the page reconstructing the
    // link from order items and timestamps.
    order.origin_offer_id
      ? supabase
          .from("offers")
          .select("id, amount_cents, counter_amount_cents")
          .eq("id", order.origin_offer_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Opening the order deals with what its notifications were about.
    markNotificationsReadForPage(supabase, user.id, [`/orders/${id}`, `/orders/${id}/checkout`]),
    // Whether the seller may review this buyer (20261005101000): a buyer who
    // checked out as a guest without a confirmed email can't be reviewed on
    // this order, so the form isn't offered.
    // Answers only a party to the order; the buyer's own review is unaffected.
    isSeller ? supabase.rpc("order_buyer_reviewable", { p_order: id }) : Promise.resolve({ data: null }),
    order.is_collection
      ? Promise.resolve({ data: null, error: null })
      : supabase.rpc("order_delivery_details", { p_order: id }),
    // Whether the seller can ask for the part back: the rule
    // create_protection_return applies, read from the database itself.
    isSeller && order.status === "disputed"
      ? adminForShipping.rpc("protection_return_state", { p_order: id }).then(({ data, error }) => {
          if (error) reportError("[orders] return eligibility could not be read", { id, error });
          return error ? null : (data as string | null);
        })
      : Promise.resolve("none"),
  ]);
  if (delivery.error) reportError("[orders] failed to read the delivery details", { id, error: delivery.error });
  const deliverTo = deliveryState({
    isCollection: order.is_collection,
    isSeller,
    paymentStatus: payment?.status ?? null,
    rows: delivery.data,
    failed: Boolean(delivery.error),
  });

  // "As purchased" reads snapshot data only (0049): covers come from the
  // gallery frozen onto the order, and category/part identity/fitment from
  // commercial_snapshot. The live listing is linked for navigation, but it is
  // never evidence of what was bought — the seller may have edited or deleted
  // it since.
  const itemIds = (items ?? []).map((i) => i.id);
  const liveShipments = (allShipments ?? []).filter(
    (s) => !["cancelled", "failed"].includes(s.status),
  );
  // The buyer's cars, main first. A buyer with no garage sees nothing rather
  // than an empty picker.
  const garageCars = orderCars(garageRows ?? [], buyerProfile?.main_car_id).map((c) => ({
    id: c.id,
    title: carTitle(c),
  }));

  // Round 2: the reads that depend on round 1's rows.
  const [signedEvidence, { data: snapshotImages }, { data: shipmentEvents }, { data: addedRows }, readable] =
    await Promise.all([
      // dispute-evidence is a private bucket (0027) — the stored `url` is
      // stale (public-shaped or a bare path), so render a short-lived signed
      // one instead. Signing needs the admin storage client; RLS already
      // gated the `evidence` select above to this order's participants.
      signEvidenceUrls(createAdminClient(), evidence ?? []),
      itemIds.length
        ? supabase
            .from("order_item_snapshot_images")
            .select("order_item_id, url, alt, position")
            .in("order_item_id", itemIds)
            .order("position")
        : Promise.resolve({ data: [] }),
      liveShipments.length
        ? adminForShipping
            .from("shipment_events")
            .select("shipment_id, status, description, occurred_at, city, state")
            .in(
              "shipment_id",
              liveShipments.map((s) => s.id),
            )
            .order("occurred_at", { ascending: false })
            .limit(12)
        : Promise.resolve({ data: [] }),
      // An item already added to one of the buyer's cars names that car
      // instead of offering "Add to a car" again.
      canAddToCar && itemIds.length && garageCars.length
        ? supabase
            .from("mod_items")
            .select("source_order_item_id, car:cars!mod_items_car_id_fkey(year, make, model, slug)")
            .in("source_order_item_id", itemIds)
            .in("car_id", garageCars.map((c) => c.id))
        : Promise.resolve({ data: [] }),
      // A returned part is its seller's draft (20261228110000), which the buyer
      // can't open: their order then names it without a link to nothing.
      isBuyer && (orderReturns ?? []).some((ret) => ret.status === "completed")
        ? supabase.from("listings").select("id").in("id", (items ?? []).flatMap((i) => i.listing_id ?? []))
        : Promise.resolve(null),
    ]);
  const openable = readable?.data ? new Set(readable.data.map((listing) => listing.id)) : null;
  const frozenGallery = new Map<string, { url: string; alt: string | null }[]>();
  for (const img of snapshotImages ?? []) {
    const list = frozenGallery.get(img.order_item_id) ?? [];
    list.push({ url: img.url, alt: img.alt });
    frozenGallery.set(img.order_item_id, list);
  }
  const snapshots = new Map(
    (items ?? []).map(
      (i) => [i.id, readCommercialSnapshot(i.commercial_snapshot)] as const,
    ),
  );

  const latestEventFor = (shipmentId: string) =>
    (shipmentEvents ?? []).find((e) => e.shipment_id === shipmentId);
  const pendingLabel = liveShipments.find(
    (s) =>
      s.direction === "outbound" &&
      s.fulfillment_type === "drvn_shipping" &&
      s.status === "pending",
  );
  const boughtLabel = liveShipments.find(
    (s) =>
      s.direction === "outbound" &&
      s.fulfillment_type === "drvn_shipping" &&
      s.status === "label_purchased",
  );

  // Returns (0055): the latest RMA that still matters.
  const activeReturn =
    (orderReturns ?? []).find(
      (r) => !["cancelled", "expired", "rejected"].includes(r.status),
    ) ?? null;

  // Shop preference-return window (§24B/§37): judged against the policy
  // FROZEN in the purchase snapshot, never the shop's current setting.
  const frozenPolicy =
    (items ?? [])
      .map((i) => snapshots.get(i.id)?.commercial.returnPolicy)
      .find((p) => p?.returnsAccepted) ?? null;
  const shopReturnDeadline =
    frozenPolicy && order.delivered_at
      ? new Date(
          new Date(order.delivered_at).getTime() +
            frozenPolicy.windowDays * 86_400_000,
        )
      : null;
  // The parts unread: the policy frozen on them is unread too, which is not
  // the same as no policy (order-parts.ts).
  const itemsUnread = Boolean(itemsError) || !items;
  if (itemsError) reportError("[orders] failed to read an order's parts", { orderId: id, error: itemsError });
  const shopReturn = shopReturnState({
    unread: itemsUnread,
    applies: isBuyer && !activeReturn && ["delivered", "completed"].includes(order.status),
    deadline: shopReturnDeadline,
    nowMs: new Date().getTime(),
  });
  const canRequestShopReturn = shopReturn === "open";

  // "As purchased" (0024/0049): what was frozen onto each part at the sale.
  // A part with nothing frozen says nothing; with none at all, no heading.
  const asPurchased = (items ?? [])
    .map((item) => {
      const snapshot = item.condition_snapshot as ConditionSnapshot;
      const snap = snapshots.get(item.id);
      const photos = frozenGallery.get(item.id) ?? [];
      const partBits = [
        snap?.part.partNumber
          ? `Part № ${snap.part.partNumber}${
              snap.part.altPartNumbers.length
                ? ` (also ${snap.part.altPartNumbers.join(", ")})`
                : ""
            }`
          : null,
        snap?.fitment.length
          ? `Fits ${snap.fitment.map(fitmentLabel).join(", ")}`
          : null,
        snap?.sourceCar && carTitle(snap.sourceCar)
          ? `From a ${carTitle(snap.sourceCar)}`
          : null,
      ].filter(Boolean);
      // An empty snapshot draws nothing: count it as none.
      const condition = conditionSummaryDraws(snapshot, snap?.listing.category, snap?.listing.subcategory) ? snapshot : null;
      return { item, snapshot: condition, snap, photos, partBits };
    })
    .filter(({ snapshot, photos, partBits }) => snapshot !== null || photos.length > 0 || partBits.length > 0);

  const addedTo = new Map<string, { title: string; slug: string }>();
  for (const row of addedRows ?? []) {
    if (row.source_order_item_id && row.car) addedTo.set(row.source_order_item_id, { title: carTitle(row.car), slug: row.car.slug });
  }

  // Falls back to the snapshot label, so a deleted account still reads sensibly.
  const counterpartyName =
    counterparty?.display_name ??
    (counterparty?.username ? `@${counterparty.username}` : null) ??
    (isBuyer ? order.seller_label : order.buyer_label) ??
    "DRVN member";

  // The case's clocks, frozen when it opened (20261107210300): the seller's
  // 3 business days, then escalation by either side until 21 business days.
  // Legacy cases count from disputed_at. Computed here, not in JSX — render
  // stays pure (`new Date()`, the purity lint's house pattern).
  const sellerResponseDueBy = order.dispute_respond_by
    ? new Date(order.dispute_respond_by)
    : order.disputed_at
      ? addBusinessDays(new Date(order.disputed_at), SELLER_RESPONSE_DAYS)
      : null;
  const escalationClosesAt = order.dispute_escalate_until
    ? new Date(order.dispute_escalate_until)
    : order.disputed_at
      ? addBusinessDays(new Date(order.disputed_at), ESCALATION_CLOSES_DAYS)
      : null;
  const sellerResponseOverdue = Boolean(
    sellerResponseDueBy && nowMs > sellerResponseDueBy.getTime(),
  );
  // N92: an offer stands for 48 hours; an expired one is no offer at all.
  // It stands only with its own time: an amount with none is an accepted
  // offer, claimed while its refund is made (disputeTurn's "refunding").
  const offerExpiresAt = order.refund_offer_expires_at ? new Date(order.refund_offer_expires_at) : null;
  const liveOffer = Boolean(
    order.refund_offer_cents && order.refund_offered_at && offerExpiresAt && offerExpiresAt.getTime() > nowMs,
  );
  // Escalation gate (escalate_order_dispute re-checks all of it): either
  // party, inside the window, not already escalated; the buyer waits out a
  // live offer.
  const canEscalate =
    (isBuyer || isSeller) &&
    order.status === "disputed" &&
    !order.dispute_escalated_at &&
    sellerResponseOverdue &&
    Boolean(escalationClosesAt && nowMs <= escalationClosesAt.getTime()) &&
    !(isBuyer && liveOffer);
  // A not-received case on an order never dispatched: the seller can still
  // dispatch (or make a collection available) while it is open.
  const caseBeforeDispatch = order.status === "disputed" && order.pre_dispute_status === "paid";
  // The pass and the scan during a case follow the same rule as the scan page
  // and pickup_redeem. The chargeback part is the database's: a pass it
  // refuses says so on mint or redemption.
  const caseHandoffOpen =
    caseBeforeDispatch && pickupHandoffState(order, { chargebackOpen: false }) === "redeemable";

  // Stripe sent the buyer back before its webhook settled the order: the
  // money is on its way, so don't ask them to pay again.
  const confirmingPayment = Boolean(processing) && isBuyer && order.status === "pending";
  const canFinishCheckout = isBuyer && order.status === "pending" && !confirmingPayment;
  const canDispatch =
    isSeller && (order.status === "paid" || caseBeforeDispatch) && !order.is_collection;
  // The top of the order (OrderNext): the sentence, the deadline and the one
  // black button, from the order's state and which side is reading.
  const top = orderTop({
    zone,
    order,
    isSeller,
    nowMs,
    confirmingPayment,
    canFinishCheckout,
    canDispatch,
    hasLabel: Boolean(pendingLabel || boughtLabel),
    notReceivedOpen,
    notReceivedOpensAt,
    notReceivedClosesAt,
    sellerResponseDueBy,
    liveOffer,
    activeReturn,
    paymentRefundedCents: payment?.refunded_cents ?? null,
  });
  // The Dispatch tile stays for what the top can't hold: a label to buy or
  // print first, or tracking to add while a never-arrived case is open.
  const dispatchTile = canDispatch && (Boolean(pendingLabel || boughtLabel) || order.status === "disputed");
  // Money only moved once the order was paid. An unpaid checkout, or one
  // that ended or was cancelled before payment, charged nobody and pays
  // nobody out. Review finding 3: a checkout that ended can still have taken
  // a payment late; that payment is the buyer's, returned, never a sale.
  const captured = ["succeeded", "refunded", "partially_refunded"].includes(payment?.status ?? "");
  const lateCapture = lateCaptureState(order);
  const moneyMoved =
    !["pending", "requires_action"].includes(order.status) &&
    !(["cancelled", "payment_failed"].includes(order.status) && !captured);

  const myReview = (reviews ?? []).find((r) => r.reviewer_id === user.id);
  const reviewedByMe = Boolean(myReview);
  const reviewWindowOpen = ["delivered", "completed"].includes(order.status) && !reviewedByMe;
  // The seller's form is held back while the buyer is unproven; the database
  // trigger refuses the insert anyway, and the form would only say so after.
  const buyerUnproven = isSeller && buyerReviewable === false;
  const canReview = reviewWindowOpen && !buyerUnproven;
  // R2-04: the same projection the Payouts ledger uses — refunds take back
  // their share and label costs come off. Unreadable adjustments leave the
  // payout unknown rather than higher than it is (R2-05). Charges carried to
  // or from another payout (20261005110100) are read the same way: only for
  // the seller, and unreadable means unknown.
  const sellerCarry = isSeller && sellerAdjustments ? await readSellerCarry(supabase, user.id) : null;
  const carried = sellerCarry ? orderCarry(sellerCarry, id) : null;
  const proceeds = sellerAdjustments && carried
    ? sellerProceeds({
        totalCents: order.total_cents,
        feeCents: order.platform_fee_cents,
        refundedCents: order.refunded_cents ?? 0,
        adjustmentsCents: sellerAdjustments.get(id) ?? 0,
        carriedCents: carried.carriedCents,
        carriedInCents: carried.carriedInCents,
      })
    : null;
  // Carried charges are "taken" once recorded and collected; a shortfall the
  // still-open payout will carry, or one not yet collected, is still to come.
  const carryTaken = Boolean(
    proceeds && carried && carried.settled && carried.carriedCents === proceeds.carriedCents
  );

  return (
    <PageFrame className="pb-10">
      {/* An order sheet is still inside Orders — the family nav says so, and
          the breadcrumb underneath names the way back to the list. */}

      <SellingNav current="orders" />
      <PageHead
        task
        eyebrow={
          <>
            <TextLink href={backToList}>Orders</TextLink> / {id.slice(0, 8).toUpperCase()} ·{" "}
            {isBuyer ? "your purchase" : "your sale"}
          </>
        }
      >
        {/* The plain title: what was bought or sold, in ink. */}
        <Statement>{partsTitle(items, itemsUnread) ?? `Order ${id.slice(0, 8).toUpperCase()}`}</Statement>
      </PageHead>

      {placed && (
        <Alert tone="ok" ico="✓" title="Order placed" className="mb-6">
          {skipped
            ? `Some lines couldn't be included: ${skipped}. Everything else is confirmed below.`
            : "Your order went through — everything about it lives on this page."}
        </Alert>
      )}

      {/* Where the order is, what to do now and by when — above the tiles,
          so a reader never opens every panel to work out whose turn it is.
          The move itself is here: its button, or what it needs shown. */}
      <OrderNext
        className="mb-6"
        label={
          lateCapture ? (
            <StatusChip tone={lateCapture === "refunded" ? "quiet" : "warn"}>
              {lateCapture === "refunded" ? "Refunded" : "Refund pending"}
            </StatusChip>
          ) : (
            <StatusChip status={order.status} late={isLate(order, nowMs)} />
          )
        }
        when={top.when ? { value: top.when.value, digits: 2, unit: top.when.unit, label: top.when.label } : undefined}
        actions={
          <>
            {top.action === "finish_checkout" && (
              <ButtonLink href={finishCheckoutHref(order)} variant="live">
                {FINISH_CHECKOUT}
              </ButtonLink>
            )}
            {top.action === "dispatch" && <DispatchForm orderId={id} isCollection={false} />}
            {/* With a DRVN Shipping label in play the label comes first: the
                top jumps to the Dispatch tile, where it is bought or printed. */}
            {top.action === "dispatch_jump" && (
              <ButtonLink href="#dispatch" variant="live">
                {boughtLabel ? "Print the label and dispatch" : "Buy a label or dispatch"}
              </ButtonLink>
            )}
            {top.action === "received" && <ReceivedButton orderId={id} />}
            {top.action === "report_not_received" && (
              <ReportProblemForm
                orderId={id}
                categories={disputeCategoriesFor("undispatched")}
                label="Report it never arrived"
                variant="live"
                className="basis-full"
              />
            )}
            {top.action === "offer_refund" && (
              <RefundOfferDialog orderId={id} totalCents={order.total_cents} variant="live" />
            )}
            {top.action === "accept_refund" && order.refund_offer_cents && order.refund_offered_at && (
              <AcceptRefundButton orderId={id} offerCents={order.refund_offer_cents} offeredAt={order.refund_offered_at} sellerName={counterpartyName} variant="live" />
            )}
            {top.action === "ready_pickup" && <ReadyForPickupButton orderId={id} withNote={false} />}
            {/* Moves still open beside the one to make: grey. */}
            {top.quiet?.includes("report_not_received") && (
              <ReportProblemForm
                orderId={id}
                categories={disputeCategoriesFor("undispatched")}
                label="Report it never arrived"
                className="basis-full"
              />
            )}
            {top.quiet?.includes("accept_refund") && order.refund_offer_cents && order.refund_offered_at && (
              <AcceptRefundButton orderId={id} offerCents={order.refund_offer_cents} offeredAt={order.refund_offered_at} sellerName={counterpartyName} />
            )}
            {top.quiet?.includes("return_jump") && <ButtonLink href="#return">See the return</ButtonLink>}
            {top.quiet?.includes("offer_refund") && <RefundOfferDialog orderId={id} totalCents={order.total_cents} />}
            {!top.unpaid && (
              <ButtonLink href={`/messages/${id}`}>
                {isBuyer ? "Message the seller" : "Message the buyer"}
              </ButtonLink>
            )}
          </>
        }
        body={
          top.body === "redeem_pickup" ? (
            <RedeemPickupForm orderId={id} />
          ) : top.body === "pickup_pass" ? (
            <PickupPassPanel orderId={id} />
          ) : undefined
        }
        bodyFirst={Boolean(top.body) && !top.action}
        steps={
          // A late payment returned: paid, then refunded (or being refunded),
          // never "Not paid" beside a refund.
          lateCapture
            ? orderSteps("refunded", { collection: order.is_collection }).map((step) =>
                step.state === "stop" && lateCapture === "pending" ? { ...step, label: "Refund pending" } : step,
              )
            : orderSteps(order.status, { progressStatus: order.pre_dispute_status, collection: order.is_collection })
        }
        note={
          top.note === "confirming" ? (
            "Payment received — the bank is confirming it. There's nothing else to do; this page updates once it clears."
          ) : top.note === "receipt" ? (
            "Confirming receipt tells DRVN to pay the seller — check the part against its condition disclosure first."
          ) : top.note === "not_received_open" && notReceivedClosesAt ? (
            <>
              {order.is_collection
                ? order.pickup_ready_at
                  ? "It still hasn't been handed over."
                  : "The seller hasn't made it available in time."
                : "It's past the latest delivery date."}{" "}
              You can report it never arrived until {dayIn(notReceivedClosesAt, zone)}. The
              seller then has {SELLER_RESPONSE_DAYS} business days to add tracking or refund you.{" "}
              <TextLink href="/protection">How protection works</TextLink>
            </>
          ) : top.note === "not_received_before" && notReceivedOpensAt ? (
            <>
              {order.is_collection
                ? order.pickup_ready_at
                  ? "It should be handed over by "
                  : "The seller should make it available by "
                : "It should arrive by "}
              {dayIn(notReceivedOpensAt, zone)}. If it hasn&apos;t, you can report it from then.
            </>
          ) : top.note === "not_received_closed" ? (
            "The window to report it never arrived has closed. Message the seller if something isn't right."
          ) : top.note === "refunded_bank" ? (
            "Banks usually show it within 5 to 10 business days."
          ) : top.action === "ready_pickup" ? (
            "Boxed and waiting? Marking it ready gives the buyer their Pickup Pass — you confirm the handoff by scanning it (or typing its code) when they arrive."
          ) : undefined
        }
      >
        <strong>{top.lead}</strong>
        {top.rest ? <> {top.rest}</> : null}
      </OrderNext>
      {originOffer && (
        <Note className="mb-4">
          From an accepted offer of{" "}
          {formatPrice(
            originOffer.counter_amount_cents ?? originOffer.amount_cents,
          )}{" "}
          —{" "}
          <TextLink href={`/offers/${originOffer.id}`}>
            open the offer
          </TextLink>
        </Note>
      )}

      <Deck as="section" layout="split" className="!items-start">
        <div className="grid grid-cols-1 gap-4">
          {/* A dispute and a return are what the order is waiting on: first,
              in the wide column (right under the top on a phone). */}
          {order.status === "disputed" && (
            <Block quiet>
              <TileHead label="Dispute" end={<Badge tone={order.dispute_escalated_at ? "live" : "spent"}>
                  {order.dispute_escalated_at
                    ? "With DRVN support"
                    : "In dispute"}
                </Badge>} />
              <p className="mt-2 text-body">
                {DISPUTE_CATEGORIES.find(
                  (c) => c.value === order.dispute_category,
                )?.label ?? "Reported a problem"}
              </p>
              {order.dispute_reason && (
                <Note>&quot;{order.dispute_reason}&quot;</Note>
              )}
              <Note>
                Opened{" "}
                {order.disputed_at
                  ? dayIn(order.disputed_at, zone)
                  : ""}
                {isBuyer ? " by you" : ` by ${counterpartyName}`}
              </Note>

              {/* Deadlines the dispute runs against (0024/0021): the seller's
                  response window, and — once it's passed — when the buyer can
                  ask DRVN to step in. Both derive from disputed_at; nothing
                  here is computed server-side beyond what canEscalate above
                  already checks. */}
              {sellerResponseDueBy && !order.dispute_escalated_at && (
                <Note>
                  {sellerResponseOverdue
                    ? `Seller response was due ${dayIn(sellerResponseDueBy, zone)} — either side can ask DRVN to step in${escalationClosesAt ? ` until ${dayIn(escalationClosesAt, zone)}` : ""}.`
                    : `Seller response due by ${dayIn(sellerResponseDueBy, zone)} (${SELLER_RESPONSE_DAYS} business days). Escalation to DRVN opens after that.`}
                </Note>
              )}
              {caseBeforeDispatch && order.dispute_category === "item_not_received" && (
                <Note>
                  {isBuyer
                    ? "If the seller hasn't added valid tracking by then, asking DRVN to step in refunds you in full."
                    : "Without valid tracking by then, DRVN refunds the buyer in full when the case is escalated."}
                </Note>
              )}

              {/* The contract this dispute is judged against: the grade and
                  checklist the listing declared, frozen at purchase (0024) —
                  distinct from anything said in the conversation since. */}
              {(items ?? []).map((item) => {
                const snapshot = item.condition_snapshot as ConditionSnapshot;
                if (!snapshot) return null;
                const snap = snapshots.get(item.id);
                return (
                  <div key={item.id} className="mt-3">
                    <ConditionSummary
                      snapshot={snapshot}
                      category={snap?.listing.category ?? undefined}
                      subcategory={snap?.listing.subcategory ?? undefined}
                      label="What the listing promised (frozen at purchase)"
                      note="This is the contract the dispute is judged against — not anything said since in the conversation below."
                    />
                  </div>
                );
              })}

              {/* Evidence: photos beat adjectives in a condition argument. */}
              {signedEvidence.length > 0 && (
                <div className="mt-3">
                  <SectionLabel>Photos on this case</SectionLabel>
                  {/* The photos on this case are one set in the viewer. */}
                  <PhotoSet
                    images={signedEvidence.map((e) => ({ url: e.url, alt: e.note ?? "Dispute evidence photo" }))}
                    label="Dispute evidence"
                  >
                    <PhotoGrid className="!mt-1">
                      {signedEvidence.map((e, index) => (
                        <PhotoTile key={e.id} view={index}>
                          <Media
                            src={e.url}
                            alt={e.note ?? "Dispute evidence photo"}
                            className="h-full w-full"
                            role="row"
                          />
                        </PhotoTile>
                      ))}
                    </PhotoGrid>
                  </PhotoSet>
                </div>
              )}
              <div className="mt-3">
                <DisputeEvidenceForm orderId={id} userId={user.id} />
              </div>

              {order.refund_offer_cents && liveOffer ? (
                <div className="mt-3 grid gap-2">
                  <Note>
                    {isBuyer
                      ? `The seller offered a refund of ${formatPrice(order.refund_offer_cents)}.`
                      : `You offered a refund of ${formatPrice(order.refund_offer_cents)} — waiting on the buyer.`}
                    {offerExpiresAt
                      ? ` The offer ends ${dayTimeIn(offerExpiresAt, zone)} (${REFUND_OFFER_HOURS} hours).`
                      : ""}
                  </Note>
                </div>
              ) : order.refund_offer_cents && !order.refund_offered_at ? (
                <div className="mt-3 grid gap-2">
                  <Note>
                    {`The ${formatPrice(order.refund_offer_cents)} refund was accepted and is being made.`}
                  </Note>
                </div>
              ) : (
                isSeller && (
                  <div className="mt-3 grid gap-4">
                    {returnUnderWay(activeReturn?.status) && (
                      <Note>
                        {activeReturn?.status === "received"
                          ? "The return was confirmed. The refund is being processed."
                          : "A return is under way, so a refund can't be offered now. The buyer gets the return's refund once you have the part back."}
                      </Note>
                    )}
                    {/* Offering a refund is the top's black button (a
                        dialog). §25: the third resolution — item back first, refund
                        after. Hidden once an RMA is already running, and
                        when nothing was ever sent to come back. */}
                    {!activeReturn && sellerReturnState(returnRule) === "refunding" && (
                      <Note>
                        A refund on this order is already on its way, so the part can&apos;t be asked back
                        as well.
                      </Note>
                    )}
                    {!activeReturn && sellerReturnState(returnRule) === "unknown" && (
                      <Note>
                        We couldn&apos;t check this order&apos;s refunds, so a return can&apos;t be started
                        right now. Refresh to try again.
                      </Note>
                    )}
                    {!activeReturn && sellerReturnState(returnRule) === "form" && (
                      <ProposeReturnForm
                        orderId={id}
                        items={(items ?? []).map((item) => ({
                          id: item.id,
                          title: item.title ?? "Part",
                          priceCents: item.price_cents,
                        }))}
                      />
                    )}
                  </div>
                )
              )}

              {/* Escalation (0024): shown once the seller-response window has
                  passed with no live offer and no prior escalation — the
                  server action re-checks all three. */}
              {canEscalate && (
                <div className="mt-3">
                  <Note>
                    {isBuyer
                      ? `The seller has had ${SELLER_RESPONSE_DAYS} business days — you can bring DRVN in.`
                      : "You can bring DRVN in to decide this case."}
                  </Note>
                  <EscalateDisputeButton orderId={id} />
                </div>
              )}

              {isBuyer && (
                <div className="mt-3">
                  <CloseDisputeButton orderId={id} />
                </div>
              )}
            </Block>
          )}

          {/* Return / RMA (0055): its own tile — goods moving back is a
              domain, not another order status. */}
          {activeReturn && (
            <Block id="return" quiet className="jumptarget">
              <TileHead
                label="Return"
                end={
                  <Badge
                    tone={
                      activeReturn.status === "completed"
                        ? "ok"
                        : activeReturn.status === "escalated"
                          ? "live"
                          : "muted"
                    }
                  >
                    {returnStateWord(activeReturn.status)}
                  </Badge>
                }
              />
              {returnRefundNote(activeReturn) && <Note>{returnRefundNote(activeReturn)}</Note>}
              {activeReturn.ship_by &&
                ["approved", "awaiting_shipment"].includes(activeReturn.status) && (
                  <Note>
                    {isBuyer ? "Ship it back by " : "Buyer ships by "}
                    {dayIn(activeReturn.ship_by, zone)} or the
                    return lapses.
                  </Note>
                )}
              {activeReturn.seller_respond_by &&
                activeReturn.status === "delivered" && (
                  <Note>
                    {isSeller ? "Confirm or flag it by " : "The seller has until "}
                    {dayTimeIn(activeReturn.seller_respond_by, zone)} —
                    silence releases the agreed refund automatically.
                  </Note>
                )}
              {activeReturn.status === "escalated" && (
                <Note>
                  DRVN is reviewing the returned item&apos;s condition — no refund
                  moves until that&apos;s settled.
                </Note>
              )}

              {activeReturn.status === "requested" && (
                <div className="mt-3">
                  {isSeller ? (
                    <ShopReturnApprovalPanel returnId={activeReturn.id} />
                  ) : (
                    <Note>
                      Waiting on the shop to approve your return request.
                    </Note>
                  )}
                </div>
              )}
              {isBuyer &&
                ["approved", "awaiting_shipment"].includes(activeReturn.status) && (
                  <div className="mt-3">
                    <ReturnShippingPanel
                      returnId={activeReturn.id}
                      sellerPaysPostage={activeReturn.responsibility === "seller"}
                    />
                  </div>
                )}
              {isSeller &&
                ["in_transit", "delivered"].includes(activeReturn.status) && (
                  <div className="mt-3">
                    <ReturnInspectionPanel
                      returnId={activeReturn.id}
                      buyerName={counterpartyName}
                      // What completing the return refunds (returns.ts).
                      refundCents={
                        activeReturn.refund_amount_cents == null
                          ? null
                          : Math.max(0, activeReturn.refund_amount_cents - activeReturn.label_deduction_cents)
                      }
                    />
                  </div>
                )}
            </Block>
          )}

          <Block>
            <SectionLabel variant="heading">
              What&apos;s on this order
            </SectionLabel>
            {itemsUnread && (
              <Note className="mt-2">
                We couldn&apos;t read this order&apos;s parts just now. The order itself is unaffected.{" "}
                <TextLink href={`/orders/${id}`}>Try again</TextLink>
              </Note>
            )}
            <RowList className="mt-2">
              {(items ?? []).map((item) => (
                <ObjectRow
                  key={item.id}
                  media={{
                    src: frozenGallery.get(item.id)?.[0]?.url,
                    alt: item.title ?? "Part",
                  }}
                  actions={
                    /* C-1. Offered once the part has actually arrived, per
                       item — an order can hold several parts and they may
                       not all be going on the same car. Built from the
                       frozen purchase record, not the live listing. A part
                       sent back is not offered; one already on a car still
                       names it. */
                    canAddToCar && (addedTo.has(item.id) || !cameBack(item)) ? (
                      <AddToCar
                        orderItemId={item.id}
                        title={item.title ?? "this part"}
                        cars={garageCars}
                        addedTo={addedTo.get(item.id) ?? null}
                      />
                    ) : undefined
                  }
                >
                  <span className="min-w-0">
                    {item.listing_id && (openable?.has(item.listing_id) ?? true) ? (
                      <RowTitle
                        href={`/listings/${item.listing_id}`}
                        className="block truncate transition-colors"
                      >
                        {item.title ?? "Part"}
                      </RowTitle>
                    ) : (
                      <RowTitle as="span" className="block truncate">
                        {item.title ?? "Part"}
                        {item.listing_id ? null : <span className="text-ink-3"> (listing removed)</span>}
                      </RowTitle>
                    )}
                    <RowMeta as="span" className="block">
                      {formatPrice(item.price_cents)}
                    </RowMeta>
                  </span>
                </ObjectRow>
              ))}
            </RowList>

          {/* As purchased (0024/0049): the condition, identity, fitment and
              photos frozen onto this order at the moment of sale — the
              contract, not the listing as it reads today. Said in the same
              block as the parts it describes. */}
          {asPurchased.length > 0 && (
            <>
              <SectionLabel variant="heading" className="mt-6 block">As purchased</SectionLabel>
              <div className="mt-3 grid gap-5">
                {asPurchased.map(({ item, snapshot, snap, photos, partBits }) => (
                    <div key={item.id} className="grid gap-3">
                      {snapshot && (
                        <ConditionSummary
                          snapshot={snapshot}
                          category={snap?.listing.category ?? undefined}
                          subcategory={snap?.listing.subcategory ?? undefined}
                          label={
                            (items ?? []).length > 1
                              ? (item.title ?? "Part")
                              : "Condition"
                          }
                          note="Declared by the seller at listing time and frozen onto this order at purchase."
                        />
                      )}
                      {partBits.length > 0 && (
                        <Note>{partBits.join(" · ")}</Note>
                      )}
                      {photos.length > 0 && (
                        <div>
                          <SectionLabel>
                            Photos at purchase
                          </SectionLabel>
                          {/* This part's photos at purchase are one set in the viewer. */}
                          <PhotoSet
                            images={photos.map((p) => ({ url: p.url, alt: p.alt ?? item.title ?? "Listing photo at purchase" }))}
                            label="Photos at purchase"
                          >
                            <PhotoGrid className="!mt-1">
                              {photos.map((p, idx) => (
                                <PhotoTile key={`${item.id}-${idx}`} view={idx}>
                                  <Media
                                    src={p.url}
                                    alt={
                                      p.alt ??
                                      item.title ??
                                      "Listing photo at purchase"
                                    }
                                    className="h-full w-full"
                                    role="row"
                                  />
                                </PhotoTile>
                              ))}
                            </PhotoGrid>
                          </PhotoSet>
                        </div>
                      )}
                    </div>
                ))}
              </div>
            </>
          )}
          </Block>

          {canReview && (
            <Block>
              <SectionLabel variant="heading">
                Rate this trade
              </SectionLabel>
              <div className="mt-3">
                <ReviewForm orderId={id} revieweeName={counterpartyName} />
              </div>
            </Block>
          )}

          {reviewWindowOpen && buyerUnproven && (
            <Block>
              <SectionLabel variant="heading">
                Rate this trade
              </SectionLabel>
              <p className="mt-2 text-ink-3">{UNPROVEN_BUYER_REVIEW_MESSAGE}</p>
            </Block>
          )}

          {myReview && (
            <Block>
              <SectionLabel variant="heading">Your review</SectionLabel>
              <p className="mt-2">
                <RatingStars rating={myReview.rating} className="!ml-0" />
              </p>
            </Block>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4">
          <Block quiet>
            <TileHead label={<>{isSeller ? "Payout breakdown" : "Payment summary"}</>} end={<SectionLabel>{order.currency}</SectionLabel>} />
            {/* Werkbank C3 — the seller's side is arithmetic they can check
                line by line, so every step is its own ruled row rather than a
                total with the working hidden. There is deliberately no
                "processing" line: DRVN charges 10% and nothing else, and
                inventing a fee the product doesn't take would be fiction. */}
            <div className="mt-2">
              <SummaryLine label={isSeller ? "Sale price" : "Parts"} value={formatPrice(order.subtotal_cents)} />
              <SummaryLine label={<>Shipping{isSeller ? " — paid by the buyer" : ""}</>} value={order.shipping_cents > 0 ? formatPrice(order.shipping_cents) : "Free"} />
              {isSeller && (
                <SummaryLine label="DRVN fee — 10% of sale + shipping" value={<>−{formatPrice(order.platform_fee_cents)}</>} />
              )}
              {isSeller && proceeds && proceeds.refundShareCents > 0 && (
                <SummaryLine label={<>Refunds — your share of {formatPrice(order.refunded_cents)}</>} value={<>−{formatPrice(proceeds.refundShareCents)}</>} />
              )}
              {isSeller && proceeds && proceeds.adjustmentsCents !== 0 && (
                <SummaryLine label="Shipping labels" value={<>{proceeds.adjustmentsCents < 0 ? "−" : "+"}{formatPrice(Math.abs(proceeds.adjustmentsCents))}</>} />
              )}
              {isSeller && proceeds && proceeds.carriedCents !== 0 && (
                <SummaryLine
                  label={
                    proceeds.carriedCents < 0
                      ? carryTaken
                        ? "Label costs — taken from a later payout"
                        : "Label costs — come off your next payout"
                      : "Label refund — credited against future label costs"
                  }
                  value={<>{proceeds.carriedCents < 0 ? "+" : "−"}{formatPrice(Math.abs(proceeds.carriedCents))}</>}
                />
              )}
              {isSeller && proceeds && proceeds.carriedInCents > 0 && (
                <SummaryLine label={<>Earlier orders&apos; label costs, kept back</>} value={<>−{formatPrice(proceeds.carriedInCents)}</>} />
              )}
              <SummaryLine
                total
                label={
                  isSeller && lateCapture
                    ? "No payout — checkout ended"
                    : order.status === "cancelled" && !moneyMoved
                      ? "Cancelled — nothing charged"
                      : isSeller
                        ? moneyMoved
                          ? "Payout to you"
                          : "Payout once paid"
                        : moneyMoved
                          ? "You paid"
                          : "To pay"
                }
                value={
                  isSeller && lateCapture
                    ? formatPrice(0)
                    : !isSeller
                      ? formatPrice(order.total_cents)
                      : proceeds
                        ? formatPrice(proceeds.payoutCents)
                        : "Unavailable"
                }
              />
            </div>
            {isSeller && moneyMoved && !lateCapture && !["cancelled", "refunded", "payment_failed"].includes(order.status) && (
              <LiveDim
                label="Payout releases"
                value={
                  order.delivered_at
                    ? "Delivery confirmed — clearing"
                    : "On delivery confirm"
                }
                live={Boolean(order.delivered_at)}
              />
            )}
            {payment && (
              <Note>
                Payment {payment.status.replace(/_/g, " ")}
                {payment.refunded_cents > 0
                  ? ` · ${formatPrice(payment.refunded_cents)} refunded`
                  : ""}
              </Note>
            )}
          </Block>

          <Block>
            <SectionLabel variant="heading" className="block">
              {isBuyer ? "The seller" : "The buyer"}
            </SectionLabel>
            {counterparty?.username ? (
              <p className="mt-2">
                <Link
                  href={`/u/${counterparty.username}`}
                  className="font-medium transition-colors hover:text-ink"
                >
                  {counterpartyName} →
                </Link>
              </p>
            ) : (
              <p className="mt-2 font-medium">{counterpartyName}</p>
            )}

            <SectionLabel variant="heading" className="mt-6 block">
              {order.is_collection ? "Collection" : "Delivery"}
            </SectionLabel>
            {deliverTo.kind === "collection" ? (
              <p className="mt-2 text-body">
                Collection in person — arrange it in the conversation.
              </p>
            ) : deliverTo.kind === "address" ? (
              <address className="mt-2 not-italic text-body leading-relaxed">
                {deliverTo.address.name}
                <br />
                {deliverTo.address.line1}
                {deliverTo.address.line2 && (
                  <>
                    <br />
                    {deliverTo.address.line2}
                  </>
                )}
                <br />
                {deliverTo.address.city}
                {deliverTo.address.state ? `, ${deliverTo.address.state}` : ""}{" "}
                {deliverTo.address.postcode}
                <br />
                {countryLabel(deliverTo.address.country)}
                {deliverTo.address.phone && (
                  <>
                    <br />
                    {deliverTo.address.phone}
                  </>
                )}
              </address>
            ) : deliverTo.kind === "after_payment" ? (
              <p className="mt-2 text-body text-ink-3">The buyer&apos;s address shows here once they&apos;ve paid.</p>
            ) : deliverTo.kind === "unread" ? (
              <p className="mt-2 text-body text-ink-3">
                We couldn&apos;t read the delivery address just now.{" "}
                <TextLink href={`/orders/${id}`}>Try again</TextLink>
              </p>
            ) : (
              <p className="mt-2 text-body text-ink-3">No address recorded.</p>
            )}

            {order.tracking_number && (
              <Note>
                {order.carrier} · {order.tracking_number}
              </Note>
            )}
          </Block>

          {/* Shipment tracking (0052): parcel-level truth for both parties —
              per-parcel detail lives here rather than in more order states. */}
          {liveShipments.length > 0 && (
            <Block>
              <SectionLabel variant="heading">Tracking</SectionLabel>
              <div className="mt-2 grid gap-3">
                {liveShipments.map((shipment) => {
                  const latest = latestEventFor(shipment.id);
                  return (
                    <div key={shipment.id} className="grid gap-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-label font-medium">
                          {[shipment.carrier, shipment.service]
                            .filter(Boolean)
                            .join(" ") ||
                            (shipment.fulfillment_type === "drvn_shipping"
                              ? "DRVN Shipping"
                              : "Shipment")}
                          {shipment.direction === "return" ? " · return" : ""}
                        </span>
                        <Badge tone={shipment.status === "delivered" ? "ok" : "muted"}>
                          {shipment.status.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      {shipment.tracking_code && (
                        <Note className="!mt-0">{shipment.tracking_code}</Note>
                      )}
                      {latest?.description && (
                        <Note className="!mt-0">
                          {latest.description}
                          {latest.city ? ` — ${latest.city}${latest.state ? `, ${latest.state}` : ""}` : ""}
                          {" · "}
                          {dayIn(latest.occurred_at, zone)}
                        </Note>
                      )}
                    </div>
                  );
                })}
              </div>
            </Block>
          )}

          {/* A not-received case on a collection never handed over: making
              it available and the handoff itself both stay possible; the
              case stays open (pickup_mint_pass / pickup_redeem). */}
          {isSeller && caseBeforeDispatch && order.is_collection && (
            <Block>
              <SectionLabel variant="heading">Pickup</SectionLabel>
              <Note>
                {order.pickup_ready_at
                  ? "The buyer reported it never arrived. Scan their Pickup Pass at handoff — the case stays open until it's closed."
                  : "The buyer reported it never arrived. Make it available now, or offer a refund in the dispute below."}
              </Note>
              <div className="mt-3">
                {caseHandoffOpen ? (
                  <RedeemPickupForm orderId={id} />
                ) : (
                  <ReadyForPickupButton orderId={id} quiet />
                )}
              </div>
            </Block>
          )}

          {isBuyer &&
            caseHandoffOpen &&
            order.is_collection &&
            order.pickup_ready_at && (
              <Block>
                <SectionLabel variant="heading">Pickup Pass</SectionLabel>
                <div className="mt-3">
                  <PickupPassPanel orderId={id} />
                </div>
              </Block>
            )}

          {dispatchTile && (
            <Block id="dispatch" className="jumptarget">
              <SectionLabel variant="heading">Dispatch</SectionLabel>
              {order.status === "disputed" ? (
                <Note>
                  The buyer reported it never arrived. Add tracking now, or offer a refund in the
                  dispute below — the case stays open either way.
                </Note>
              ) : (
                order.dispatch_by && (
                  <Note>
                    Dispatch by {dayIn(order.dispatch_by, zone)}.
                  </Note>
                )
              )}
              <div className="mt-3 grid gap-4">
                {pendingLabel && order.status === "paid" && (
                  <BuyLabelPanel
                    orderId={id}
                    quotedCents={pendingLabel.quoted_cents}
                  />
                )}
                {boughtLabel && (
                  <LabelReadyPanel
                    shipmentId={boughtLabel.id}
                    labelUrl={boughtLabel.label_reference}
                    trackingCode={boughtLabel.tracking_code}
                    carrier={boughtLabel.carrier}
                  />
                )}
                {pendingLabel || boughtLabel ? (
                  <Disclosure summary="Shipping it yourself instead?">
                    <div className="mt-3">
                      <DispatchForm orderId={id} isCollection={order.is_collection} quiet />
                    </div>
                  </Disclosure>
                ) : (
                  <DispatchForm orderId={id} isCollection={order.is_collection} quiet />
                )}
              </div>
            </Block>
          )}

          {isSeller && ["pending", "paid"].includes(order.status) && (
            <Block quiet>
              <SectionLabel variant="heading">
                Can&apos;t fulfil this?
              </SectionLabel>
              <Note>
                Cancelling refunds the buyer in full and puts the part back on
                sale. If the buyer asked to cancel, this is where you do it.
              </Note>
              <div className="mt-3">
                <CancelOrder orderId={id} triggerClassName={buttonClass("default")} />
              </div>
            </Block>
          )}

          {isBuyer &&
            ["shipped", "delivered", "completed"].includes(order.status) && (
              <Block quiet>
                <SectionLabel variant="heading">
                  Something wrong?
                </SectionLabel>
                <Note>
                  Item missing, damaged or not as described — open a dispute and
                  the seller can offer a refund.{" "}
                  <TextLink href="/protection">
                    How protection works
                  </TextLink>
                </Note>
                {/* The claim window (dispute-command.ts): 30 days from
                    delivery. Once it has closed, the form would only be
                    refused on submit — say so instead of offering it. */}
                {reportWindowClosed && reportClosesAt ? (
                  <Note>
                    The {DISPUTE_WINDOW_DAYS}-day window to report a problem
                    closed on {dayIn(reportClosesAt, zone)}. Message
                    the seller below if something isn&apos;t right.
                  </Note>
                ) : (
                  <>
                    {reportClosesAt && (
                      <Note>
                        You can report a problem until{" "}
                        {dayIn(reportClosesAt, zone)} —{" "}
                        {DISPUTE_WINDOW_DAYS} days after delivery.
                      </Note>
                    )}
                    <div className="mt-3">
                      <ReportProblemForm orderId={id} />
                    </div>
                  </>
                )}
              </Block>
            )}

          {shopReturn === "unknown" && (
            <Block>
              <SectionLabel variant="heading">Returns</SectionLabel>
              <Note className="mt-3">
                We couldn&apos;t read this order&apos;s return policy just now, so we can&apos;t say whether the shop takes
                it back. <TextLink href={`/orders/${id}`}>Try again</TextLink>
              </Note>
            </Block>
          )}

          {canRequestShopReturn && shopReturnDeadline && frozenPolicy && (
            <Block>
              <SectionLabel variant="heading">Returns</SectionLabel>
              <div className="mt-3">
                <RequestShopReturnForm
                  orderId={id}
                  windowDays={frozenPolicy.windowDays}
                  deadline={shopReturnDeadline.toISOString()}
                  zone={zone}
                />
              </div>
            </Block>
          )}
        </div>
      </Deck>

      <Foot
        left={`DRVN — order ${id.slice(0, 8).toUpperCase()}`}
        right={<Link href={backToList}>All orders →</Link>}
      />
    </PageFrame>
  );
}
