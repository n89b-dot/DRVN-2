import Link from "next/link";

import {
  Alert,
  Block,
  ButtonLink,
  EmptyState,
  FieldHint,
  FilterGroup,
  FilterLink,
  Foot,
  Narrowing,
  NoticeRow,
  PageFrame,
  Pagination,
  ScrollActiveIntoView,
  SectionLabel,
  Statement,
} from "@/components/ui";
import { withParams as buildParams } from "@/lib/url-params";

import { MarkAllRead } from "./mark-all-read";
import type { noticeDays } from "./notice-days";
import { NoticesOpened } from "./notices-opened";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHOOSE = "/settings/notifications";

/** One row of filters: everything, unread, or one kind. `section` is the
 *  notices' own column: marketplace is buying and selling, engagement is
 *  people (followers, likes, reviews, reports). They don't combine. */
export type Show = "all" | "unread" | "marketplace" | "engagement";

const EMPTY: Record<Exclude<Show, "all">, string> = {
  unread: "Nothing unread. Everything else is under Everything.",
  marketplace: "Nothing about buying and selling yet.",
  engagement: "Nothing from people yet: followers, likes and reviews land here.",
};

export type NoticeView = { id: string; title: string; body: string | null; href: string | null; read_at: string | null; created_at: string };

export type NotificationsViewProps = {
  show: Show;
  page: number;
  days: ReturnType<typeof noticeDays<NoticeView>>;
  failed: boolean;
  nothingEver: boolean;
  hasMore: boolean;
  /** The bell's count; null when it couldn't be read. */
  unreadTotal: number | null;
  notice?: string;
  noticeId?: string;
  unlinkedUnread: string[];
};

/** The query string for a choice of filter, and the page. */
export function notificationsHref(show: Show, page = 1) {
  return buildParams(
    "/notifications",
    {},
    {
      filter: show === "unread" ? "unread" : undefined,
      section: show === "marketplace" || show === "engagement" ? show : undefined,
      page: page > 1 ? String(page) : undefined,
    },
  );
}

/**
 * What /notifications draws, from what the page read: the statement, Mark
 * all as read while anything is unread, one row of filters and one list
 * grouped Today · Yesterday · Earlier. A failed read is said, with Try again.
 */
export function NotificationsView({ show, page, days, failed, nothingEver, hasMore, unreadTotal, notice, noticeId, unlinkedUnread }: NotificationsViewProps) {
  return (
    // The three header destinations (cart, notifications, saved) share one
    // measure, so moving between the bar's icons doesn't jump the content.
    <PageFrame width="wide" className="pb-6">
      <header className="mb-6 grid justify-items-start gap-3 pt-4">
        <SectionLabel as="p">Notifications</SectionLabel>
        <Statement size="m">
          <strong>While</strong> you were away.
        </Statement>
        {!failed && (unreadTotal ?? 0) > 0 && <MarkAllRead />}
      </header>

      {notice === "read_failed" && (
        <Alert
          tone="live"
          ico="!"
          title="That notification is still unread"
          role="alert"
          className="mb-4"
          after={
            noticeId && UUID_RE.test(noticeId) ? (
              <ButtonLink href={`/notifications/open/${noticeId}`} prefetch={false}>
                Open it again
              </ButtonLink>
            ) : undefined
          }
        >
          We couldn&apos;t save that you&apos;d opened it. Open it again.
        </Alert>
      )}

      {failed ? (
        <EmptyState
          title="We couldn't load your notifications"
          action={<ButtonLink href={notificationsHref(show, page)}>Try again</ButtonLink>}
        >
          Nothing was lost. This page reads them again when you try.
        </EmptyState>
      ) : nothingEver ? (
        // Nothing has ever arrived: one empty state that says what will.
        <EmptyState icon="bell" title="You're all caught up" action={<ButtonLink href={CHOOSE}>Choose what notifies you</ButtonLink>}>
          Offers, sales and questions on your parts, new followers and saved-search matches land here.
        </EmptyState>
      ) : (
        // The row sits at the block's own padding, one step (16px) above
        // the first day: in a block a filter row has no page margins
        // (06-cards-feeds; the sides keep the phone's bleed).
        <Block className="grid gap-4">
          <FilterGroup ariaLabel="Show" scroll>
            {/* On a phone the chosen filter can be off the edge: bring it into view. */}
            <ScrollActiveIntoView />
            <FilterLink href={notificationsHref("all")} selected={show === "all"}>
              Everything
            </FilterLink>
            <FilterLink href={notificationsHref("unread")} selected={show === "unread"}>
              Unread
            </FilterLink>
            <FilterLink href={notificationsHref("marketplace")} selected={show === "marketplace"}>
              Buying &amp; selling
            </FilterLink>
            <FilterLink href={notificationsHref("engagement")} selected={show === "engagement"}>
              People
            </FilterLink>
          </FilterGroup>
          <Narrowing keep="notifications">
            {days.length ? (
              days.map((day, d) => (
                <section key={day.label} aria-labelledby={`notices-${day.label}`} className="grid">
                  <SectionLabel as="h2" id={`notices-${day.label}`}>
                    {day.label}
                  </SectionLabel>
                  <ul>
                    {day.rows.map(({ row, when }, r) => (
                      <li key={row.id} data-key={row.id}>
                        <NoticeRow
                          // Opening goes through /notifications/open/[id], so
                          // following a notice is also its read receipt.
                          href={row.href ? `/notifications/open/${row.id}` : undefined}
                          unread={!row.read_at}
                          title={row.title}
                          body={row.body}
                          when={when}
                          at={row.created_at}
                          // The list ends without a line under its last row.
                          last={d === days.length - 1 && r === day.rows.length - 1}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            ) : (
              <FieldHint className="py-4">{show === "all" ? "Nothing on this page." : EMPTY[show]}</FieldHint>
            )}
          </Narrowing>
          <Pagination
            page={page}
            hasMore={hasMore}
            hrefFor={(p) => notificationsHref(show, p)}
          />
        </Block>
      )}

      <NoticesOpened unlinkedUnread={unlinkedUnread} />

      {/* "Choose what notifies you" once: the empty state's button when there
          is nothing, the foot otherwise. */}
      <Foot left="DRVN — notifications" right={nothingEver ? undefined : <Link href={CHOOSE}>Choose what notifies you →</Link>} />
    </PageFrame>
  );
}
