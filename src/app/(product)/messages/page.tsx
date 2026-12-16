import { redirect } from "next/navigation";

import { EmptyState, PageFrame, SplitView } from "@/components/ui";
import { readUnreadMessages } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { MessagesHead } from "./messages-head";
import { InboxPane, parseInboxParams } from "./inbox-pane";

export const metadata = { title: "Messages - DRVN" };

/**
 * The inbox. One row per PERSON (20260928140000): everything you and Kaito
 * have said about the seats you sold him and the wheels he's shipping you is
 * one conversation, with each deal as a chip. On desktop the list sits beside
 * an open conversation; here, with none open, the right pane invites a pick.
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

  const waiting = await readUnreadMessages(supabase, user.id);

  return (
    <PageFrame className="pb-6">
      <SplitView
        head={<MessagesHead waiting={waiting} as="h1" />}
        show="list"
        paneLabel="Conversation"
        inbox={<InboxPane supabase={supabase} me={user.id} params={params} />}
      >
        <EmptyState icon="comment" title="Pick someone to talk to">
          Each conversation is one person — every order and offer between you, in one place.
        </EmptyState>
      </SplitView>
    </PageFrame>
  );
}
