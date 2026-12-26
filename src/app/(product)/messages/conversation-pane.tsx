import { ConversationHead, DealCard } from "@/components/commerce";
import { ButtonLink } from "@/components/ui";
import {
  loadThread,
  markConversationRead,
  unreadShown,
  type InboxRow,
  type resolveThreadTarget,
} from "@/features/commerce/conversations";
import { composerAbout, defaultDealKey, shortTitle } from "@/features/commerce/deals";
import { loadBuyerOffersLeft } from "@/features/commerce/offers-left";
import { markNotificationsReadForPage } from "@/lib/notifications-read";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import type { createClient } from "@/lib/supabase/server";
import { readerTimeZone } from "@/lib/viewer-timezone-server";

import { PersonMore } from "./[id]/person-more";
import { amountShownInThread, stripDeals } from "./[id]/deal-strip";
import { ThreadView } from "./[id]/thread-view";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type ThreadTarget = NonNullable<Awaited<ReturnType<typeof resolveThreadTarget>>>;

/** The peek's thread, straight off its inbox row: a row is a conversation
 *  (its id) with one other member (its person), which is all a thread needs
 *  to be found. No second read: the inbox only lists the member's own
 *  conversations, and the thread's reads are held to its members as well. */
export function peekTarget(row: InboxRow): ThreadTarget {
  return { conversationId: row.id, otherId: row.person.id, dealKey: null };
}

/**
 * One conversation as the pane beside the list draws it: who, the deals
 * between you, and the thread with its composer. The conversation page
 * opens it (and marks it read); on a wide screen /messages shows the newest
 * as a peek, which reads nothing as seen (`open: false`).
 */
export async function loadConversationPane({
  supabase,
  me,
  target,
  routeId,
  before,
  about: aboutParam,
  open,
}: {
  supabase: Supabase;
  me: string;
  target: ThreadTarget;
  /** The id the page was opened by (a conversation, or an order or offer). */
  routeId: string;
  /** A history link's place. */
  before?: string;
  /** The deal a reply defaults to, from the link. */
  about?: string;
  /** Opened by the member: marks the conversation and its offers' notices
   *  read, and the person's name is the page's h1. */
  open: boolean;
}) {
  // Review finding 17: read first, then mark read only what was shown. A
  // failed read marks nothing, and a message arriving in between stays new.
  const thread = await loadThread(supabase, me, target, before);
  const { person, deals } = thread;
  const liveOfferRows = thread.offers.filter((f) => deals.some((d) => d.key === `offer:${f.id}` && d.active));
  // A buyer has 3 offers on a part. The card says how many are left, and
  // leaves "Counter back" off at none, only where the reader is the buyer
  // answering a counter, so only those are read: one read for all of them,
  // beside the read receipt, and none in a conversation without one.
  const answering = liveOfferRows.filter((f) => f.buyer_id === me && f.status === "countered");
  const [buyerOffersLeft] = await Promise.all([
    loadBuyerOffersLeft(supabase, me, answering.map((f) => f.listing_id)),
    open && target.conversationId
      ? markConversationRead(supabase, me, target.conversationId, unreadShown(thread, me))
      : undefined,
  ]);

  const about = aboutParam && deals.some((d) => d.key === aboutParam) ? aboutParam : null;
  const composerDefault = about ?? target.dealKey ?? defaultDealKey(deals, thread.lastMessageDealKey);
  const aboutLabels = Object.fromEntries(deals.map((d) => [d.key, shortTitle(d.title)]));
  const liveOffers = liveOfferRows.map((f) => ({
    id: f.id,
    status: f.status,
    amountCents: f.amount_cents,
    counterAmountCents: f.counter_amount_cents,
    // A seller's counter runs up to the asking price, with its ruler, as on
    // Offers (round 9, 17).
    askingCents: f.asking_cents ?? null,
    incoming: f.seller_id === me,
    title: shortTitle(f.title),
    expiresAt: f.expires_at,
    round: f.round_count ?? 0,
    // Known only for a counter the reader is answering as the buyer.
    buyerOffersLeft: answering.includes(f) ? buyerOffersLeft.get(f.listing_id) : undefined,
    amountShown: amountShownInThread(f.id, deals),
  }));
  if (open && !thread.messagesFailed) {
    // A live offer is decided right here, so its bell notification is dealt
    // with too (as it is on /offers/[id]).
    const seenOffers = new Set(liveOffers.map((o) => `/offers/${o.id}`));
    if (target.dealKey?.startsWith("offer:")) seenOffers.add(`/offers/${target.dealKey.slice(6)}`);
    await markNotificationsReadForPage(supabase, me, [...seenOffers]);
  }
  const activeCount = deals.filter((d) => d.active).length;
  const subline = [
    person.username ? `@${person.username}` : null,
    deals.length ? `${deals.length} deal${deals.length === 1 ? "" : "s"} with you${activeCount ? ` · ${activeCount} open` : ""}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const conversationPath = `/messages/${target.conversationId ?? routeId}`;

  const pane = (
    <>
      <ConversationHead
        level={open ? "h1" : "h2"}
        name={person.name}
        avatar={person.avatar}
        sub={subline}
        end={
          <PersonMore
            personId={person.id}
            name={person.name}
            username={person.username}
            context={target.conversationId ? `From conversation ${target.conversationId}` : "From messages"}
          />
        }
      />

      {deals.length > 0 && (
        <div className="dealstrip">
          {stripDeals(deals).map((deal) => (
            <DealCard
              key={deal.key}
              href={deal.href}
              title={deal.title}
              image={deal.image}
              tone={deal.tone}
              eyebrow={`${deal.side === "buying" ? "Buying" : "Selling"} · ${deal.state ?? deal.label}`}
              amount={formatPrice(deal.amountCents)}
              action={
                deal.action && deal.kind === "order" ? (
                  <ButtonLink href={deal.action.href} variant={deal.tone === "move" ? "live" : "ghost"}>
                    {deal.action.label}
                  </ButtonLink>
                ) : undefined
              }
            />
          ))}
        </div>
      )}

      <ThreadView
        // Whose view it is as well as which conversation: both members read
        // the same one, and nothing of the first may stay for the second.
        key={`${me}:${target.conversationId ?? routeId}`}
        conversationId={target.conversationId}
        me={me}
        otherId={person.id}
        otherName={person.firstName}
        messages={thread.messages}
        events={thread.events}
        aboutLabels={aboutLabels}
        liveOffers={liveOffers}
        composerDeals={composerAbout(deals)}
        composerDefault={composerDefault}
        loadFailed={thread.messagesFailed}
        hasEarlier={thread.hasEarlier}
        earliest={thread.earliest}
        viewingHistory={Boolean(before)}
        basePath={conversationPath}
        initialTimeZone={(await readerTimeZone()) ?? "UTC"}
      />
    </>
  );

  return { person, pane };
}
