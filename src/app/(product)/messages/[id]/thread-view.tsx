"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import {
  Button,
  FieldHint,
  MessageBubble,
  MessageRun,
  TextLink,
  ThreadDivider,
  ThreadEvent,
} from "@/components/ui";
import { buildTimeline, type TimelineMessage } from "@/features/commerce/conversation-timeline";
import { ConversationComposer, type ComposerDeal } from "@/features/commerce/conversation-composer";
import type { DealEvent } from "@/features/commerce/deals";
import { LiveConversation } from "@/features/commerce/live-messages";
import { OfferDecision, offerWaitsOnReader } from "@/features/commerce/offer-decision";
import { timeSaid } from "@/lib/format";
import { dayKeyIn, validTimeZone } from "@/lib/viewer-timezone";

export type LiveOffer = {
  id: string;
  status: string;
  amountCents: number;
  counterAmountCents: number | null;
  /** The listing's asking price: a seller's counter goes no higher. */
  askingCents: number | null;
  incoming: boolean;
  title: string;
  expiresAt: string | null;
  round: number;
  /** Said in the thread only when the header doesn't show this offer. */
  amountShown: boolean;
};

function dayLabel(iso: string, timeZone: string): string {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86_400_000);
  const day = dayKeyIn(iso, timeZone);
  if (day === dayKeyIn(now.toISOString(), timeZone)) return "Today";
  if (day === dayKeyIn(yesterday.toISOString(), timeZone)) return "Yesterday";
  const sameYear = day.slice(0, 4) === dayKeyIn(now.toISOString(), timeZone).slice(0, 4);
  return new Date(iso).toLocaleDateString(undefined, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  });
}

function timeLabel(iso: string, timeZone: string): string {
  return timeSaid(iso, timeZone);
}

/** Within this distance of the end, the reader is "at the latest" and new
 *  messages are followed; further up, they're reading history (RR-14). */
const PINNED_SLACK_PX = 160;

/** The browser's zone doesn't change while the page is open. */
const noSubscription = () => () => {};

/**
 * Where the history scrolls: on a wide, tall window the thread is its own
 * column (the person and the deal stay above it, the composer below); on a
 * phone or a window under 860px tall, the page itself. Read from the
 * stylesheet, so crossing either size moves with it.
 */
function threadScroller(thread: HTMLElement | null): HTMLElement | null {
  if (!thread) return null;
  const { overflowY } = getComputedStyle(thread);
  return overflowY === "auto" || overflowY === "scroll" ? thread : null;
}

function nearLatest(thread: HTMLElement | null): boolean {
  const own = threadScroller(thread);
  if (own) return own.scrollTop + own.clientHeight >= own.scrollHeight - PINNED_SLACK_PX;
  const doc = document.documentElement;
  return window.innerHeight + window.scrollY >= doc.scrollHeight - PINNED_SLACK_PX;
}

/**
 * Take the reader to the latest message without animating. The page's
 * `scroll-behavior: smooth` would otherwise run the scroll through the whole
 * history, and every frame of it fires the scroll listener below with the
 * reader far from the end — un-pinning them, so a message landing mid-scroll
 * showed "1 new message" instead of being followed. It also kept moving the
 * page after it looked settled: a reader who scrolled up at that moment was
 * carried a frame further down. With the thread as its own column only its
 * history moves; the page stays where it is, with Messages' head in view.
 * A pane that isn't drawn (a phone's list beside the newest) moves nothing.
 */
function scrollToLatest(thread: HTMLElement | null, end: HTMLElement | null) {
  if (!end || end.getClientRects().length === 0) return;
  const own = threadScroller(thread);
  if (own) {
    own.scrollTop = own.scrollHeight;
    // The page moves just enough to show the latest, if it must.
    end.scrollIntoView({ block: "nearest", behavior: "instant" });
  } else end.scrollIntoView({ block: "end", behavior: "instant" });
}

/**
 * A person-first conversation: what was said and what happened, in order,
 * in the reader's own timezone. Runs of one side's messages share a name and
 * time; events (offers, shipping, dispute notes) sit between them; a live
 * offer is decided at the foot of the thread, right above the reply box.
 */
export function ThreadView({
  conversationId,
  me,
  otherId,
  otherName,
  messages,
  events,
  aboutLabels,
  liveOffers,
  composerDeals,
  composerDefault,
  hasEarlier,
  earliest,
  viewingHistory,
  basePath,
  initialTimeZone,
}: {
  conversationId: string | null;
  me: string;
  otherId: string;
  otherName: string;
  messages: TimelineMessage[];
  events: DealEvent[];
  /** deal key → short part name, for the run's "about" tag. */
  aboutLabels: Record<string, string>;
  liveOffers: LiveOffer[];
  composerDeals: ComposerDeal[];
  composerDefault: string | null;
  hasEarlier: boolean;
  earliest: string | null;
  viewingHistory: boolean;
  basePath: string;
  /** The zone the server rendered in (the viewer's cookie, else UTC). The
   *  first browser render uses it too, so both build the same tree. */
  initialTimeZone: string;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  // An offer waiting on this member's decision is the view's black button.
  const decisionWaiting = liveOffers.some(offerWaitsOnReader);
  // RR-13: hydrate in the zone the server rendered in, then switch to the
  // reader's real zone. The member frame remembers it for the next server
  // render (src/lib/reader-time-zone.tsx).
  const timeZone = useSyncExternalStore(
    noSubscription,
    () => validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? initialTimeZone,
    () => initialTimeZone,
  );
  const timeline = useMemo(
    () => buildTimeline({ messages, events, me, otherName, dayOf: (iso) => dayKeyIn(iso, timeZone) }),
    [messages, events, me, otherName, timeZone],
  );
  // The about tag only earns its place when there's more than one deal.
  const showAbout = Object.keys(aboutLabels).length > 1;

  // RR-14: land on the newest message once, then follow new ones only while
  // the reader is at the latest (or sent it themselves). Someone scrolled up
  // reading history keeps their place and gets a "new messages" button.
  const latest = messages.at(-1);
  const latestId = latest?.id ?? null;
  const latestMine = latest?.sender_id === me;
  const messageCount = messages.length;
  const pinned = useRef(true);
  const landed = useRef(false);
  // How many messages the reader had at the latest; a refresh can bring
  // several at once, and the button counts all of them.
  const seenCount = useRef(0);
  const countRef = useRef(messageCount);
  useEffect(() => {
    countRef.current = messageCount;
  });
  const [unseen, setUnseen] = useState(0);
  // Send: a message of the member's own lifts once, when it comes in as the
  // newest while they were already at the latest. Coming back to the latest
  // from earlier messages, or opening the thread, lifts nothing.
  const [sendSeen, setSendSeen] = useState(() => ({
    latestId,
    history: viewingHistory,
    known: new Set(messages.map((m) => m.id)),
    sent: null as string | null,
  }));
  if (sendSeen.latestId !== latestId || sendSeen.history !== viewingHistory) {
    const fresh = !viewingHistory && !sendSeen.history && latestMine && latestId && !sendSeen.known.has(latestId);
    setSendSeen({
      latestId,
      history: viewingHistory,
      known: new Set([...sendSeen.known, ...messages.map((m) => m.id)]),
      sent: fresh ? latestId : null,
    });
  }
  const justSent = sendSeen.sent;
  // Beside the list, the conversation is a column that ends at the foot of
  // the window: it is told where it starts (--pane-top), since the page's
  // head above it changes height with the window and the title's size.
  useEffect(() => {
    const pane = threadRef.current?.parentElement;
    if (!pane?.classList.contains("splitinbox__pane")) return;
    // From the layout, not the box drawn: while the page arrives its blocks
    // are still rising (a translate), which the drawn box would count.
    const fit = () => {
      let top = 0;
      for (let el: HTMLElement | null = pane; el; el = el.offsetParent as HTMLElement | null) top += el.offsetTop;
      pane.style.setProperty("--pane-top", `${Math.round(top)}px`);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  useEffect(() => {
    const thread = threadRef.current;
    const onScroll = () => {
      pinned.current = nearLatest(thread);
      if (pinned.current) {
        seenCount.current = countRef.current;
        setUnseen(0);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    thread?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      thread?.removeEventListener("scroll", onScroll);
    };
  }, []);
  useEffect(() => {
    if (viewingHistory || !latestId) return;
    if (!landed.current || pinned.current || latestMine) {
      landed.current = true;
      scrollToLatest(threadRef.current, endRef.current);
      pinned.current = true;
      seenCount.current = messageCount;
      setUnseen(0);
    } else {
      setUnseen(Math.max(1, messageCount - seenCount.current));
    }
  }, [viewingHistory, latestId, latestMine, messageCount]);

  return (
    <>
      {viewingHistory && (
        <FieldHint>
          Viewing earlier messages —{" "}
          <TextLink href={basePath}>
            back to the latest →
          </TextLink>
        </FieldHint>
      )}

      <div ref={threadRef} className="convthread" aria-live="polite" data-testid="conversation">
        {hasEarlier && earliest && (
          <div className="flex justify-center pb-2">
            <TextLink href={`${basePath}?before=${encodeURIComponent(earliest)}`}>
              ← Earlier messages
            </TextLink>
          </div>
        )}

        {timeline.length === 0 && (
          <FieldHint className="text-center">
            Nothing said yet. Questions about fitment, condition or delivery go here — {otherName} sees them straight away.
          </FieldHint>
        )}

        {timeline.map((item) => {
          if (item.type === "day") {
            return (
              <div key={item.key} className="convthread__day" data-testid="day-divider">
                <ThreadDivider>
                  <span suppressHydrationWarning>{dayLabel(item.at, timeZone)}</span>
                </ThreadDivider>
              </div>
            );
          }
          if (item.type === "event") {
            return (
              <ThreadEvent key={item.key} live={item.live} when={item.at}>
                {item.actor ? (
                  <span>
                    <b>{item.actor}</b>
                    {item.joiner}
                    {item.text}
                  </span>
                ) : (
                  <span>{item.text}</span>
                )}
              </ThreadEvent>
            );
          }
          return (
            <MessageRun
              key={item.key}
              me={item.me}
              who={item.me ? "You" : otherName}
              when={item.at}
              whenLabel={timeLabel(item.at, timeZone)}
              about={showAbout && item.dealKey ? aboutLabels[item.dealKey] : undefined}
              foot={item.seen ? "Seen" : undefined}
            >
              {item.messages.map((m) => (
                <MessageBubble
                  key={m.id}
                  photos={m.photos}
                  photoAlt={`Photo from ${item.me ? "you" : otherName}`}
                  sent={m.id === justSent}
                >
                  {m.body || undefined}
                </MessageBubble>
              ))}
            </MessageRun>
          );
        })}

        {!viewingHistory &&
          liveOffers.map((offer) => (
            <OfferDecision
              key={offer.id}
              offerId={offer.id}
              status={offer.status}
              amountCents={offer.amountCents}
              counterAmountCents={offer.counterAmountCents}
              askingCents={offer.askingCents ?? undefined}
              incoming={offer.incoming}
              counterpartyName={otherName}
              partTitle={offer.title}
              expiresAt={offer.expiresAt}
              round={offer.round}
              amountShown={offer.amountShown}
            />
          ))}
      </div>

      {viewingHistory ? (
        <div className="flex justify-center pt-3">
          <TextLink href={basePath}>
            Back to the latest to reply →
          </TextLink>
        </div>
      ) : (
        <ConversationComposer
          meId={me}
          otherId={otherId}
          otherFirstName={otherName}
          deals={composerDeals}
          defaultDealKey={composerDefault}
          quiet={decisionWaiting}
          floating={
            unseen > 0 ? (
              <Button
                variant="live"
                onClick={() => {
                  scrollToLatest(threadRef.current, endRef.current);
                  pinned.current = true;
                  seenCount.current = messageCount;
                  setUnseen(0);
                }}
              >
                {unseen === 1 ? "1 new message" : `${unseen} new messages`} ↓
              </Button>
            ) : undefined
          }
        />
      )}
      <div ref={endRef} aria-hidden="true" />

      {!viewingHistory && <LiveConversation conversationId={conversationId} />}
    </>
  );
}
