import { notFound, redirect } from "next/navigation";

import { PageFrame, SplitView } from "@/components/ui";
import { resolveThreadTarget } from "@/features/commerce/conversations";
import { readUnreadMessages } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { loadConversationPane } from "../conversation-pane";
import { MessagesHead } from "../messages-head";
import { InboxPane, inboxQuery, parseInboxParams } from "../inbox-pane";

export const metadata = { title: "Conversation - DRVN" };


/**
 * One conversation — one person. `[id]` is the conversation; an order or offer
 * id is also accepted (old links, "Message the seller") and redirects to the
 * person's conversation once one exists, defaulting the reply to that deal.
 *
 * The header names the person and the deals between you; the timeline mixes
 * what was said with what happened (offers, counters, shipping, disputes);
 * a live offer can be decided right where it's being discussed.
 */
export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ before?: string; about?: string; q?: string; filter?: string; page?: string }>;
}) {
  const { id } = await params;
  const raw = await searchParams;
  const inboxParams = parseInboxParams(raw);
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/messages/${id}`)}`);

  const target = await resolveThreadTarget(supabase, user.id, id);
  if (!target) notFound();

  // Opened by order/offer id but the person's conversation exists: land on it,
  // with the reply defaulted to the deal the link was about. A history link
  // (`before`) keeps its place: dropping it showed the latest messages and the
  // composer to someone who had asked for the earlier ones.
  if (target.conversationId && target.conversationId !== id) {
    const before = raw.before && !Number.isNaN(Date.parse(raw.before)) ? raw.before : undefined;
    redirect(`/messages/${target.conversationId}${inboxQuery(inboxParams, { about: target.dealKey ?? undefined, before })}`);
  }

  const { person, pane } = await loadConversationPane({
    supabase,
    me: user.id,
    target,
    routeId: id,
    before: raw.before,
    about: raw.about,
    open: true,
  });
  // After the conversation is marked read, so the head's count leaves it out.
  const unread = await readUnreadMessages(supabase, user.id);

  return (
    <PageFrame className="pb-6">
      <SplitView
        // Beside the list only: a phone's open conversation starts at the way back.
        head={<MessagesHead unread={unread} as="p" />}
        show="detail"
        paneLabel={`Conversation with ${person.name}`}
        back={{ href: `/messages${inboxQuery(inboxParams)}`, label: "All conversations" }}
        inbox={
          <InboxPane
            supabase={supabase}
            me={user.id}
            params={inboxParams}
            activeId={target.conversationId ?? id}
          />
        }
      >
        {pane}
      </SplitView>
    </PageFrame>
  );
}
