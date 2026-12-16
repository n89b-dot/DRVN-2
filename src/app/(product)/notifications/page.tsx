import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { reportError } from "@/lib/monitoring";
import { mutedKindFilter } from "@/lib/notification-prefs";
import { loadUnreadNotificationCount } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { validTimeZone, VIEWER_TZ_COOKIE } from "@/lib/viewer-timezone";

import { noticeDays } from "./notice-days";
import { NOTICES_PAGE_SIZE } from "./page-size";
import { NotificationsView, type Show } from "./notifications-view";

export const metadata = { title: "Notifications - DRVN" };

type Row = {
  id: string;
  kind: string;
  section: string;
  title: string;
  body: string | null;
  href: string | null;
  read_at: string | null;
  created_at: string;
};

/** This request's clock, outside render so the component stays pure. */
function requestTime(): Date {
  return new Date();
}

/**
 * Notifications (7.2d): the statement, Mark all as read while anything is
 * unread, one row of filters and one list grouped Today · Yesterday ·
 * Earlier in the reader's days. Muted kinds (Settings) and the page (25)
 * are applied in the query, so a page is never short while more exist.
 * A read that fails is said, never thrown.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; section?: string; page?: string; notice?: string; id?: string }>;
}) {
  const { filter, section, page: pageParam, notice, id: noticeId } = await searchParams;
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const show: Show =
    filter === "unread" ? "unread" : section === "marketplace" || section === "engagement" ? section : "all";
  const page = Math.max(1, Number(pageParam) || 1);
  const from = (page - 1) * NOTICES_PAGE_SIZE;
  const timeZone = validTimeZone((await cookies()).get(VIEWER_TZ_COOKIE)?.value) ?? "UTC";

  // The bell's count starts alongside; the muted kinds shape the page query.
  const unreadCountRead = loadUnreadNotificationCount(supabase, user.id);
  // The column is closed to members (N62); this answers only for the caller.
  const { data: prefs } = await supabase.rpc("my_notification_prefs");

  let query = supabase
    .from("notifications")
    .select("id, kind, section, title, body, href, read_at, created_at", { count: "exact" })
    .eq("user_id", user.id);
  if (show === "unread") query = query.is("read_at", null);
  if (show === "marketplace" || show === "engagement") query = query.eq("section", show);
  const muted = mutedKindFilter(prefs);
  if (muted) query = query.or(muted);

  const [listRead, unreadTotal, everRead] = await Promise.all([
    query.order("created_at", { ascending: false }).range(from, from + NOTICES_PAGE_SIZE - 1),
    unreadCountRead,
    // Whether anything has ever arrived: with a filter on, the page's own
    // count can't say. Unfiltered it is the same number, so no second trip.
    show === "all"
      ? Promise.resolve({ count: null, error: null })
      : supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  // A page past the last notice (PGRST103) is an empty page, not a failure.
  const pastEnd = listRead.error?.code === "PGRST103";
  const failed = Boolean((listRead.error && !pastEnd) || everRead.error);
  if (failed) reportError("[notifications] failed to load", listRead.error ?? everRead.error);

  const rows: Row[] = failed || pastEnd ? [] : (listRead.data ?? []);
  const total = listRead.count ?? 0;
  const nothingEver = !failed && (show === "all" ? total === 0 && page === 1 : everRead.count === 0);
  const hasMore = from + NOTICES_PAGE_SIZE < total;
  const days = noticeDays(rows, requestTime(), timeZone);
  const unlinkedUnread = rows.filter((row) => !row.href && !row.read_at).map((row) => row.id);

  return (
    <NotificationsView
      show={show}
      page={page}
      days={days}
      failed={failed}
      nothingEver={nothingEver}
      hasMore={hasMore}
      unreadTotal={unreadTotal}
      notice={notice}
      noticeId={noticeId}
      unlinkedUnread={unlinkedUnread}
      timeZone={timeZone}
    />
  );
}
