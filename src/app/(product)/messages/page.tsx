import { redirect } from "next/navigation";

import { EmptyState, PageFrame, SplitView } from "@/components/ui";
import { resolveThreadTarget } from "@/features/commerce/conversations";
import { readUnreadMessages } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { loadConversationPane, peekTarget } from "./conversation-pane";
import { MessagesHead } from "./messages-head";
import { InboxPane, parseInboxParams, readInbox } from "./inbox-pane";
import { PinPeek } from "./pin-peek";

export const metadata = { title: "Messages - DRVN" };

/**
 * The inbox. One row per PERSON (20260928140000): everything you and Kaito
 * have said about the seats you sold him and the wheels he's shipping you is
 * one conversation, with each deal as a line. On a wide screen the newest
 * conversation is open beside the list as a peek, read as nothing seen
 * until it is opened; a phone shows the list alone.
 *
 * Review finding 2: the peek has a working reply box, so it is pinned for
 * the visit. The first answer draws the newest as the peek, with no second
 * round trip, and once the page is up `PinPeek` names it in the address
 * (`?peek=`, where the pane is shown). Every later render of that address —
 * a live refresh, the 20-second poll — draws that same conversation,
 * however the list reorders.
 * A newer message elsewhere moves the list, never the conversation someone
 * may be typing in. Searching or filtering the list is a new address, which
 * pins its own newest; what was typed is kept by the reply box itself.
 */
export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; page?: string; peek?: string }>;
}) {
  const raw = await searchParams;
  const params = parseInboxParams(raw);
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const [unread, inbox] = await Promise.all([readUnreadMessages(supabase, user.id), readInbox(supabase, user.id, params)]);
  const pinned = raw.peek ? await pinnedPeek(supabase, user.id, raw.peek, inbox.failed ? [] : inbox.rows) : null;
  const newest = inbox.failed ? undefined : inbox.rows[0];
  const target = pinned ?? (newest ? peekTarget(newest) : null);
  const peekId = target?.conversationId ?? undefined;
  const peek = target && peekId
    ? await loadConversationPane({ supabase, me: user.id, target, routeId: peekId, open: false })
    : null;

  return (
    <PageFrame className="pb-6">
      <SplitView
        head={<MessagesHead unread={unread} as="h1" />}
        show="list"
        peek={Boolean(peek)}
        paneLabel={peek ? `Conversation with ${peek.person.name}` : "Conversation"}
        inbox={<InboxPane supabase={supabase} me={user.id} params={params} loaded={inbox} peekId={peek ? peekId : undefined} />}
      >
        {peek && peekId ? (
          <>
            {/* No conversation pinned yet (or one that isn't the member's):
                the newest is pinned once the page is up. */}
            {peekId !== raw.peek && <PinPeek id={peekId} />}
            {peek.pane}
          </>
        ) : (
          <EmptyState icon="comment" title="Pick someone to talk to">
            Each conversation is one person — every order and offer between you, in one place.
          </EmptyState>
        )}
      </SplitView>
    </PageFrame>
  );
}

/** The pinned conversation, when it is one of the member's own: straight
 *  off its inbox row when the list shows it, else read (it may be on another
 *  page, or outside a filter, by now). */
async function pinnedPeek(
  supabase: Awaited<ReturnType<typeof getPageClient>>,
  me: string,
  id: string,
  rows: Parameters<typeof peekTarget>[0][]
) {
  const row = rows.find((r) => r.id === id);
  if (row) return peekTarget(row);
  const target = await resolveThreadTarget(supabase, me, id);
  // Only a conversation id pins (an order or offer id opens its page).
  return target?.conversationId === id ? target : null;
}
