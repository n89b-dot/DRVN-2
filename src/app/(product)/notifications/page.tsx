import Link from "next/link";
import { redirect } from "next/navigation";

import { Rv } from "@/components/livesheet";
import {
  Alert,
  AttentionText,
  ButtonLink,
  EmptyState,
  FilterGroup,
  FilterLink,
  Foot,
  NarrowColumn,
  Pagination,
  SectionLabel,
} from "@/components/ui";
import { mutedKindFilter } from "@/lib/notification-prefs";
import { loadUnreadNotificationCount } from "@/lib/shell-counts";
import { withParams as buildParams } from "@/lib/url-params";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { MarkAllRead } from "./mark-all-read";
import { reportError } from "@/lib/monitoring";

export const metadata = { title: "Notifications - DRVN" };

const PAGE_SIZE = 25;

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

type SectionFilter = "engagement" | "marketplace";

function withParams(
  params: Record<string, string | undefined>,
  overrides: Record<string, string | undefined>
) {
  return buildParams("/notifications", params, overrides);
}

function Section({
  label,
  rows,
  empty,
}: {
  label: string;
  rows: Row[];
  empty: string;
}) {
  const unread = rows.filter((r) => !r.read_at).length;

  return (
    <Rv className="tile">
      <div className="tile__head">
        <SectionLabel variant="heading">{label}</SectionLabel>
        {unread > 0 ? (
          <span className="chip chip--live">{unread} new</span>
        ) : (
          rows.length > 0 && <span className="chip">{rows.length}</span>
        )}
      </div>
      {rows.length > 0 ? (
        <ul className="feed">
          {rows.map((row) => {
            const content = (
              <span className="min-w-0 flex-1">
                <span className={row.read_at ? "block" : "block font-medium"}>
                  {row.title}
                  {!row.read_at && (
                    <AttentionText role="img" aria-label="unread" className="ml-2">
                      ●
                    </AttentionText>
                  )}
                </span>
                {/* A sentence, so the sans voice — mono is for labels and figures. */}
                {row.body && <span className="mt-1 block text-micro text-dim">{row.body}</span>}
              </span>
            );

            return (
              <li key={row.id}>
                <time dateTime={row.created_at}>
                  {new Date(row.created_at).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "short",
                  })}
                </time>
                {row.href ? (
                  // Routed through /notifications/open/[id] so opening a row
                  // is also the read receipt, without turning every row into
                  // a form (a plain link keeps middle-click / new-tab working).
                  <Link
                    href={`/notifications/open/${row.id}`}
                    prefetch={false}
                    className="min-w-0 flex-1 transition-colors hover:text-live"
                  >
                    {content}
                  </Link>
                ) : (
                  content
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-2 text-micro text-dim">{empty}</p>
      )}
    </Rv>
  );
}

/**
 * Reads the real `notifications` table (migration 0009).
 *
 * Filters (`?filter=unread`, `?section=`), muted kinds (Settings) and
 * pagination (`?page=`, 25/page) are all applied at the query level, so a
 * page is never short — or empty — while more notifications exist.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; section?: string; page?: string; notice?: string }>;
}) {
  const { filter, section: sectionParam, page: pageParam, notice } = await searchParams;
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const unreadOnly = filter === "unread";
  const section: SectionFilter | undefined =
    sectionParam === "engagement" || sectionParam === "marketplace" ? sectionParam : undefined;
  const page = Math.max(1, Number(pageParam) || 1);
  const from = (page - 1) * PAGE_SIZE;

  // The member's muted kinds shape the page query itself; the badge count
  // starts alongside, since it reads the preferences on its own.
  const unreadCountRead = loadUnreadNotificationCount(supabase, user.id);
  // The column is closed to members (N62); this answers only for the caller.
  const { data: prefs } = await supabase.rpc("my_notification_prefs");

  let query = supabase
    .from("notifications")
    .select("id, kind, section, title, body, href, read_at, created_at", { count: "exact" })
    .eq("user_id", user.id);
  if (unreadOnly) query = query.is("read_at", null);
  if (section) query = query.eq("section", section);
  const muted = mutedKindFilter(prefs);
  if (muted) query = query.or(muted);
  query = query.order("created_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);

  const filtered = unreadOnly || Boolean(section);
  const [
    { data: rows, count, error },
    totalUnreadCount,
    { count: everCount },
  ] =
    await Promise.all([
      query,
      unreadCountRead,
      // Whether there is anything at all — with filters on, the page count
      // above can't say. Unfiltered it is the same number, so no second trip.
      filtered
        ? supabase
            .from("notifications")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id)
        : Promise.resolve({ count: null }),
    ]);

  if (error) {
    reportError("[notifications] failed to load", error);
    throw new Error("Could not load your notifications");
  }

  const visible = rows ?? [];

  const engagement = visible.filter((r) => r.section === "engagement");
  const marketplace = visible.filter((r) => r.section === "marketplace");
  const unreadTotal = totalUnreadCount;
  const total = count ?? 0;
  const nothingEver = (filtered ? (everCount ?? 0) : total) === 0;
  const hasMore = from + PAGE_SIZE < total;

  const params = {
    filter: unreadOnly ? "unread" : undefined,
    section,
  };

  return (
    // The three header destinations (cart, notifications, saved) share one
    // measure, so moving between the bar's icons doesn't jump the content.
    <NarrowColumn width="wide">
      <Rv as="header" className="pagehead pagehead--task">
        <SectionLabel>
          Notifications
          {unreadTotal > 0 && (
            <>
              {" · "}
              <AttentionText>{unreadTotal} unread</AttentionText>
            </>
          )}
        </SectionLabel>
        <h1>
          While you were away.
        </h1>
        <p className="sub">
          New followers, saves and reviews in one list, marketplace business in the other — so an
          offer never buries a new follower.
        </p>
        {unreadTotal > 0 && (
          <div className="mt-4">
            <MarkAllRead />
          </div>
        )}
      </Rv>

      {notice === "read_failed" && (
        <Alert tone="live" ico="!" title="That notification is still unread" role="alert">
          We couldn&apos;t save the read state. Try opening it again.
        </Alert>
      )}

      {/* Nothing has ever arrived: one empty state that says what will,
          instead of two filter rows over two empty group cards. */}
      {nothingEver ? (
        <EmptyState
          mark="●"
          title="You're all caught up"
          action={
            <ButtonLink href="/settings#signals" variant="ghost">
              Choose what notifies you
            </ButtonLink>
          }
        >
          New followers, saves of your builds, and offers, sales and questions on your parts, land here.
        </EmptyState>
      ) : (
        <>
      {/* Two independent filter axes, not one five-way choice. Run together in
          a single wrapping row — separated only by a middot — a phone breaks
          them at whatever width runs out, and "Unread" can end up sitting
          beside "Marketplace" as though picking one replaced the other. They
          combine (`?filter=unread&section=marketplace`), so they are drawn as
          two labelled groups on the same chip — two chip styles on one page
          read as two different kinds of control. */}
      <FilterGroup label="Read state" ariaLabel="Filter by read state" stack>
        <FilterLink
          href={withParams(params, { filter: undefined, page: undefined })}
          selected={!unreadOnly}
        >
          All
        </FilterLink>
        <FilterLink
          href={withParams(params, { filter: "unread", page: undefined })}
          selected={unreadOnly}
        >
          Unread
        </FilterLink>
      </FilterGroup>
      <FilterGroup label="Type" ariaLabel="Filter by type" scroll className="!mt-0">
        <FilterLink
          href={withParams(params, { section: undefined, page: undefined })}
          selected={!section}
        >
          All
        </FilterLink>
        <FilterLink
          href={withParams(params, { section: "engagement", page: undefined })}
          selected={section === "engagement"}
        >
          Your builds
        </FilterLink>
        <FilterLink
          href={withParams(params, { section: "marketplace", page: undefined })}
          selected={section === "marketplace"}
        >
          Marketplace
        </FilterLink>
      </FilterGroup>

      <div className="deck">
        {(!section || section === "engagement") && (
          <Section
            label="You and your builds — followers, saves and reviews"
            rows={engagement}
            empty={
              unreadOnly
                ? "No unread activity here"
                : "Quiet — new followers, saves and reviews land here"
            }
          />
        )}
        {(!section || section === "marketplace") && (
          <Section
            label="Marketplace — offers, sales and questions"
            rows={marketplace}
            empty={
              unreadOnly
                ? "No unread marketplace activity"
                : "Quiet — offers, sales, questions and dispatch updates land here"
            }
          />
        )}
      </div>

        </>
      )}

      <Pagination
        page={page}
        hasMore={hasMore}
        hrefFor={(p) => withParams(params, { page: p === 1 ? undefined : String(p) })}
      />

      <Foot
        left="DRVN — notifications"
        right={<Link href="/settings#signals">Choose what notifies you →</Link>}
      />
    </NarrowColumn>
  );
}
