import { redirect } from "next/navigation";

import { EmptyState, PageFrame, SplitView } from "@/components/ui";
import { resolveThreadTarget } from "@/features/commerce/conversations";
import { readUnreadMessages } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { loadConversationPane } from "./conversation-pane";
import { MessagesHead } from "./messages-head";
import { InboxPane, parseInboxParams, readInbox } from "./inbox-pane";

export const metadata = { title: "Messages - DRVN" };

/**
 * The inbox. One row per PERSON (20260928140000): everything you and Kaito
 * have said about the seats you sold him and the wheels he's shipping you is
 * one conversation, with each deal as a line. On a wide screen the newest
 * conversation is open beside the list as a peek, read as nothing seen
 * until it is opened; a phone shows the list alone.
 */
export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; page?: string }>;
}) {
  const params = parseInboxParams(await searchParams);
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const [unread, inbox] = await Promise.all([readUnreadMessages(supabase, user.id), readInbox(supabase, user.id, params)]);
  const newest = inbox.failed ? undefined : inbox.rows[0];
  const target = newest ? await resolveThreadTarget(supabase, user.id, newest.id) : null;
  const peek = newest && target ? await loadConversationPane({ supabase, me: user.id, target, routeId: newest.id, open: false }) : null;

  return (
    <PageFrame className="pb-6">
      <SplitView
        head={<MessagesHead unread={unread} as="h1" />}
        show="list"
        peek={Boolean(peek)}
        paneLabel={peek ? `Conversation with ${peek.person.name}` : "Conversation"}
        inbox={<InboxPane supabase={supabase} me={user.id} params={params} loaded={inbox} peekId={peek ? newest?.id : undefined} />}
      >
        {peek ? (
          peek.pane
        ) : (
          <EmptyState icon="comment" title="Pick someone to talk to">
            Each conversation is one person — every order and offer between you, in one place.
          </EmptyState>
        )}
      </SplitView>
    </PageFrame>
  );
}
