import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Rv } from "@/components/livesheet";
import {
  buttonClass,
  ButtonLink,
  FieldHint,
  Foot,
  MessageBubble,
  MessageRun,
  MessageThread,
  Note,
  ObjectRow,
  PageFrame,
  Readout,
  RowList,
  RowMeta,
  SectionLabel,
  SellingNav,
  SplitView,
  TextLink,
  TileHead,
} from "@/components/ui";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { reportError } from "@/lib/monitoring";
import { markThreadMessagesRead } from "@/features/commerce/actions";
import { markNotificationsReadForPage } from "@/lib/notifications-read";

import { OfferRound as OfferRoundRow, StatusChip } from "@/components/commerce";
import { StopBuyerAgent } from "@/features/agent/stop-buyer-agent";
import { AskAgentButton } from "@/features/agent/ask-agent-button";
import { showAskAgent } from "@/lib/agent/show-ask";
import { PRICE_ROUND_COLUMNS, agentPriceLine, type PriceRound } from "@/features/commerce/agent-price";
import { CancelOrder } from "@/features/commerce/cancel-order";
import { OfferDecision } from "@/features/commerce/offer-decision";
import { offerHistoryFromRounds, type HistoryMandate, type OfferRound } from "@/features/commerce/offer-history";

import { OffersHead } from "../offers-head";
import { loadOffersList, OffersListPane, offersQuery, parseOffersParams } from "../offers-list";
import { dayTimeIn, timeLeftSaid } from "@/lib/format";
import { readerTimeZone } from "@/lib/viewer-timezone-server";
import { cardDeliveryLabel } from "@/lib/marketplace/delivery";
import { againstAsking, liveAmountCents } from "@/lib/offer-amount";
import { carTitle } from "@/lib/vehicles/label";

/** How much of the conversation the offer page previews. */
const PREVIEW_COUNT = 3;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return { title: `Offer ${id.slice(0, 8)} - DRVN` };
}

type HistoryEntry = { label: string; at: string; amount?: number; viaAgent?: boolean; reason?: string };

/**
 * One offer's full thread: listing context, the complete action history
 * (made → countered → accepted/declined/withdrawn/expired), the message
 * thread, and whichever actions the viewer's role and the offer's status
 * allow. Replaces the inline conversation that used to render on /orders.
 */
export default async function OfferThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ role?: string; status?: string; listing?: string; page?: string }>;
}) {
  const { id } = await params;
  // The list beside the offer keeps its own state from the URL.
  const listParams = parseOffersParams(await searchParams);
  const supabase = await getPageClient();
  const zone = await readerTimeZone();
  const user = await getViewer();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/offers/${id}`)}`);

  const { data: offer, error: offerError } = await supabase
    .from("offers")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (offerError)
    reportError("[offers] failed to load offer", { id, offerError });
  if (!offer) notFound();

  const { data: listing } = await supabase
    .from("listings")
    .select("id, title, price_cents, seller_id, status, shipping_cents, shipping_mode, allows_collection, source_car_id")
    .eq("id", offer.listing_id)
    .maybeSingle();
  if (!listing) notFound();

  // Only the buyer who made the offer, or the seller of the listing it was
  // made on, may see this thread.
  const incoming = listing.seller_id === user.id;
  const isBuyer = offer.buyer_id === user.id;
  if (!incoming && !isBuyer) notFound();

  const counterpartyId = incoming ? offer.buyer_id : listing.seller_id;

  const [
    { data: image },
    { data: counterparty },
    { data: rawMessages },
    { data: rounds },
    { count: buyerOffersUsed },
    { data: ownMandate },
    list,
    { data: sourceCar },
  ] = await Promise.all([
      supabase
        .from("listing_images")
        .select("url")
        .eq("listing_id", listing.id)
        .order("position")
        .limit(1)
        .maybeSingle(),
      counterpartyId
        ? supabase
            .from("profiles")
            .select("id, display_name, username")
            .eq("id", counterpartyId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("messages")
        .select("id, sender_id, body, created_at")
        .eq("offer_id", id)
        .eq("kind", "message")
        .order("created_at", { ascending: false })
        .limit(PREVIEW_COUNT),
      // Every move as it happened (migration 20261017150000). Missing or
      // unreadable rounds fall back to the history the offer row implies.
      supabase
        .from("offer_rounds")
        .select(PRICE_ROUND_COLUMNS)
        .eq("offer_id", id)
        .order("round_no"),
      // The buyer's offers on this part, across every thread: 3 in all,
      // counter-backs and below-minimum attempts included.
      supabase
        .from("offer_rounds")
        .select("id", { count: "exact", head: true })
        .eq("listing_id", listing.id)
        .eq("buyer_id", offer.buyer_id)
        .eq("actor_role", "buyer")
        .in("kind", ["offer", "counter", "below_minimum"]),
      // The viewer's own agent limits here (owner-only, A2), for the one-line
      // reasons under their agent's turns, and — while it is live — the
      // buyer's "Stop negotiating for me". The other side's never load.
      supabase
        .from("agent_mandates")
        .select("id, status, minimum_cents, target_cents, style")
        .eq("owner_id", user.id)
        .eq("listing_id", listing.id)
        .eq("scope", incoming ? "seller" : "buyer")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      // The list beside it, in the same round. Opened from a notice with no
      // list state in the URL, it shows the side this member is on.
      loadOffersList(supabase, user.id, listParams, listParams.role ?? (incoming ? "received" : "made")),
      // The car the part came off, when the seller linked one: said in the
      // part's row, as the listing says it.
      listing.source_car_id
        ? supabase.from("cars").select("year, make, model, owner_id").eq("id", listing.source_car_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  // This viewer's read receipt for the thread — scoped to messages
  // addressed to them, safe to call unconditionally on every render.
  await Promise.all([
    markThreadMessagesRead(supabase, user.id, { offerId: id }),
    // Opening the offer deals with what its notification was about.
    markNotificationsReadForPage(supabase, user.id, [`/offers/${id}`]),
  ]);

  // The order an acceptance produced, by the canonical relation (migration
  // 0034). This used to be a guess — every order_item for the listing, then
  // the buyer's most recent matching order — which only held while a listing
  // sold exactly once. `origin_offer_id` is written inside offer_accept_begin
  // in the same transaction that creates the order, and is unique, so an
  // offer can never resolve to somebody else's transaction.
  //
  // Null on offers accepted before 0034 was applied: those rows were left
  // unlinked rather than backfilled from a heuristic, so the thread simply
  // doesn't offer a checkout link for them.
  let acceptedOrderId: string | null = null;
  let acceptedOrderStatus: string | null = null;
  let checkoutStarted = true;
  if (offer.status === "accepted") {
    const { data: order } = await supabase
      .from("orders")
      .select("id, status")
      .eq("origin_offer_id", offer.id)
      .maybeSingle();
    acceptedOrderId = order?.id ?? null;
    acceptedOrderStatus = order?.status ?? null;
    // Cancel before checkout (A1): settle_seller_cancellation refuses once
    // the buyer's checkout is frozen, so the control only shows before that.
    // The frozen copy holds the buyer's address, which members don't read
    // off the row (20261220170000): only whether there is one is asked,
    // with the service role, of the order this member's offer made.
    if (order) {
      const { data: frozen } = await createAdminClient()
        .from("orders")
        .select("accepted_checkout_shipping")
        .eq("id", order.id)
        .maybeSingle();
      checkoutStarted = frozen?.accepted_checkout_shipping != null;
    }
  }
  const canCancelBeforeCheckout =
    incoming && acceptedOrderId != null && acceptedOrderStatus === "pending" && !checkoutStarted;
  // The buyer's running "Negotiate for me" on this part (readiness 64).
  const buyerMandateLive = isBuyer && ownMandate != null && (ownMandate.status === "active" || ownMandate.status === "paused");
  // AG-4: when an agent fixed the price the buyer is about to pay, say so here too.
  const priceLine = isBuyer && offer.status === "accepted" && rounds?.length ? agentPriceLine(rounds as PriceRound[]) : null;
  // "Ask your agent" about this offer (readiness 85), when the chat is open and the member's agent isn't off.
  const agentChat = await showAskAgent(user.id);

  const counterpartyName =
    counterparty?.display_name ??
    (counterparty?.username ? `@${counterparty.username}` : "DRVN member");

  // The latest few lines about this offer; the whole relationship lives in
  // the person's conversation (/messages), which this links into.
  const preview = [...(rawMessages ?? [])].reverse();

  // Derived history, oldest first — every column already on the offer row
  // is a timestamped state change. Used only when the rounds can't be read.
  const derived: HistoryEntry[] = [
    {
      label: incoming
        ? `${counterpartyName} offered ${formatPrice(offer.amount_cents)}`
        : `You offered ${formatPrice(offer.amount_cents)}`,
      at: offer.created_at,
      amount: offer.amount_cents,
    },
  ];
  if (offer.countered_at && offer.counter_amount_cents) {
    derived.push({
      label: incoming
        ? `You countered at ${formatPrice(offer.counter_amount_cents)}`
        : `${counterpartyName} countered at ${formatPrice(offer.counter_amount_cents)}`,
      at: offer.countered_at,
      amount: offer.counter_amount_cents,
    });
  }
  if (offer.status === "accepted" && offer.responded_at) {
    derived.push({
      label: incoming ? "You accepted" : `${counterpartyName} accepted`,
      at: offer.responded_at,
    });
  }
  if (offer.status === "declined" && offer.responded_at) {
    derived.push({
      label: incoming ? "You declined" : `${counterpartyName} declined`,
      at: offer.responded_at,
    });
  }
  if (offer.status === "expired" && offer.responded_at) {
    derived.push({ label: "Offer expired unanswered", at: offer.responded_at });
  }
  if (offer.status === "withdrawn") {
    derived.push({
      // N77: the seller withdrew the listing, which ended the offer.
      label: offer.ended_reason === "listing_withdrawn"
        ? isBuyer
          ? "The seller withdrew this listing, so the offer ended"
          : "You withdrew the listing, so the offer ended"
        : offer.ended_reason === "shipping_changed"
          ? isBuyer
            ? "The seller changed how this part ships, so the offer ended"
            : "You changed how this part ships, so the offer ended"
          : isBuyer
          ? "You withdrew the offer"
          : `${counterpartyName} withdrew the offer`,
      at: offer.updated_at,
    });
  }

  const mandate: HistoryMandate | null = ownMandate
    ? {
        minimumCents: ownMandate.minimum_cents,
        targetCents: ownMandate.target_cents,
        style: ownMandate.style as HistoryMandate["style"],
      }
    : null;
  const history: HistoryEntry[] = rounds?.length
    ? offerHistoryFromRounds(rounds as OfferRound[], {
        incoming,
        mandate,
        endedReason: offer.ended_reason,
        otherName: counterparty ? counterpartyName : null,
      })
    : derived;

  const live = offer.status === "open" || offer.status === "countered";
  // What the dateline says depends on how the offer stands: a live offer
  // expires; a settled one says what happened and when — never "Expired"
  // with a future date on an offer that was withdrawn or accepted.
  const stamp = (iso: string | null | undefined) => (iso ? dayTimeIn(iso, zone) : null);
  const settledAt: Record<string, [string, string | null | undefined]> = {
    accepted: ["Accepted", offer.responded_at],
    declined: ["Declined", offer.responded_at],
    withdrawn: ["Withdrawn", offer.updated_at],
    expired: ["Expired", offer.responded_at ?? offer.expires_at],
  };
  // While it is live the decision card says when the turn runs out, except
  // to a seller waiting on their own counter: only then is it said here.
  const left = offer.expires_at ? timeLeftSaid(offer.expires_at) : null;
  const expiresLabel = live
    ? incoming && offer.status === "countered" && left
      ? `Expires in ${left}`
      : null
    : settledAt[offer.status]
      ? [settledAt[offer.status][0], stamp(settledAt[offer.status][1])].filter(Boolean).join(" ")
      : null;

  const lead = liveAmountCents(offer);
  const gap = againstAsking(lead, listing.price_cents);
  const backToList = `/offers${offersQuery({ ...listParams, role: listParams.role ?? list.role })}`;
  // The part in one line: its asking price, how it gets to the buyer, and
  // the car it came off when the seller linked one.
  const delivery = cardDeliveryLabel(listing);
  const offCar = sourceCar ? carTitle(sourceCar) : "";
  const partMeta = [
    listing.price_cents != null ? `Asking ${formatPrice(listing.price_cents)}` : null,
    delivery,
    offCar ? `From ${sourceCar?.owner_id === user.id ? "your" : "a"} ${offCar}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <PageFrame>
      <SellingNav current="offers" />
      <SplitView
        show="detail"
        paneLabel={`Offer on ${listing.title}`}
        back={{ href: backToList, label: "All offers" }}
        head={<OffersHead waiting={list.attention} as="p" />}
        inbox={<OffersListPane data={list} params={listParams} activeId={offer.id} zone={zone} />}
      >
        {/* One white block: who and where it stands, then the figure live
            now against asking (it leads), the part, the decision, then the
            history and the conversation. The h1 is the small line naming
            the offer; "Offers" above both is not. */}
        <div className="flex flex-wrap items-center gap-2">
          <SectionLabel as="h1">
            {incoming ? `Offer from ${counterpartyName}` : `Offer to ${counterpartyName}`}
          </SectionLabel>
          <StatusChip status={offer.status} />
        </div>
        <div className="grid gap-1">
          <Readout cents={lead} size="3xl" announce />
          {(listing.price_cents != null || gap) && (
            // A line of its own under the amount, the asking price in ink (20,
            // then 22 wide). Grey is ink-3, not the statement's second tone:
            // the tone falls under 4.5:1 at this size on the offer's grey.
            <p className="text-section font-semibold leading-[1.1] tracking-[-0.03em] text-ink-3 min-[901px]:text-title-22">
              on <span className="text-ink">{formatPrice(listing.price_cents)}</span> asking{gap && <> · {gap}</>}
            </p>
          )}
        </div>
        <ObjectRow
          quiet
          href={`/listings/${listing.id}`}
          media={{ src: image?.url ?? undefined, alt: listing.title }}
          title={listing.title}
          meta={partMeta || undefined}
        />
        {expiresLabel && <RowMeta as="p">{expiresLabel}</RowMeta>}

        {/* Mounted whatever the status, so the move that settles the offer
            keeps its result note when this page comes back settled
            (OfferDecision renders nothing for a settled offer it didn't
            settle). The figure is the Readout above, so the card leaves it
            out; Accept still names it. */}
        <Rv className="empty:hidden" stagger={1}>
          <OfferDecision
            offerId={offer.id}
            status={offer.status}
            amountCents={offer.amount_cents}
            counterAmountCents={offer.counter_amount_cents}
            incoming={incoming}
            counterpartyName={counterpartyName}
            expiresAt={offer.expires_at}
            round={offer.round_count}
            buyerOffersLeft={buyerOffersUsed == null ? undefined : Math.max(0, 3 - buyerOffersUsed)}
            amountShown={false}
            askingCents={listing.price_cents}
            block
          />
        </Rv>

        {/* Accepted offers name the order they became — by the canonical
            relation (0034), not by guessing at the buyer's recent orders. */}
        {acceptedOrderId && (
          <div className="flex flex-wrap items-center gap-4">
            {acceptedOrderStatus === "pending" && isBuyer ? (
              <ButtonLink href={`/orders/${acceptedOrderId}/checkout`} variant="live">
                Complete checkout →
              </ButtonLink>
            ) : null}
            <TextLink href={`/orders/${acceptedOrderId}`}>Order {acceptedOrderId.slice(0, 8).toUpperCase()} →</TextLink>
            {priceLine && (
              <RowMeta as="span" className="basis-full">
                {priceLine.text}
              </RowMeta>
            )}
          </div>
        )}
        {/* Mounted for any buyer mandate here, live or not, so "Stop
            negotiating for me" keeps its "Stopped." when this page comes back
            with the mandate revoked. */}
        {isBuyer && ownMandate && (
          <div className="grid gap-2 empty:hidden">
            <StopBuyerAgent mandateId={ownMandate.id} offerId={offer.id} live={buyerMandateLive} />
            {buyerMandateLive && (
              <FieldHint className="!mt-0">
                Your agent is negotiating this part within your max. Stopping it leaves this offer as it stands.
              </FieldHint>
            )}
          </div>
        )}
        {agentChat && (
          <div className="flex flex-wrap items-center gap-3">
            <AskAgentButton about={{ kind: "listing", id: listing.id }} />
          </div>
        )}
        {canCancelBeforeCheckout && acceptedOrderId && (
          <div className="grid gap-2">
            <CancelOrder orderId={acceptedOrderId} label="Cancel before checkout" triggerClassName={buttonClass("destructive", "justify-self-start")} />
            <FieldHint className="!mt-0">Only until the buyer starts checkout. No mark against you during the beta.</FieldHint>
          </div>
        )}
        {offer.status === "accepted" && !acceptedOrderId && (
          <Note plain>
            This offer was accepted before orders recorded which offer they came from — find it in <TextLink href="/orders">Orders</TextLink>.
          </Note>
        )}

        <section>
          <TileHead label="History" />
          <RowList as="ol">
            {history.map((entry, i) => (
              <OfferRoundRow
                key={i}
                who={entry.label}
                when={dayTimeIn(entry.at, zone)}
                viaAgent={entry.viaAgent}
                reason={entry.reason}
              />
            ))}
          </RowList>
        </section>

        <section>
          <TileHead
            label={`Conversation with ${counterpartyName}`}
            end={
              <TextLink href={`/messages/${offer.id}`}>
                {preview.length ? "Open the conversation →" : "Message →"}
              </TextLink>
            }
          />
          {preview.length > 0 ? (
            <MessageThread className="mt-2">
              {preview.map((m) => (
                <MessageRun
                  key={m.id}
                  me={m.sender_id === user.id}
                  who={m.sender_id === user.id ? "You" : counterpartyName}
                  when={m.created_at}
                  whenLabel={dayTimeIn(m.created_at, zone)}
                >
                  <MessageBubble>{m.body}</MessageBubble>
                </MessageRun>
              ))}
            </MessageThread>
          ) : (
            <FieldHint className="mt-2">No messages yet. Agents never message the other side; only you do.</FieldHint>
          )}
        </section>
      </SplitView>

      <Foot left="DRVN — each turn on an offer lasts 72 hours" right={<Link href={backToList}>All offers →</Link>} />
    </PageFrame>
  );
}
