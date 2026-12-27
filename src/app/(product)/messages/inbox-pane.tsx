
import { ConversationRow, DealChip } from "@/components/commerce";
import {
  Alert,
  ButtonLink,
  EmptyState,
  FilterLink,
  Finder,
  Pagination,
  TextLink,
} from "@/components/ui";
import { inboxDeals, shortTitle } from "@/features/commerce/deals";
import { INBOX_FILTERS, loadInbox, loadOpenQuestions, type InboxFilter } from "@/features/commerce/conversations";
import type { createClient } from "@/lib/supabase/server";
import { withParams } from "@/lib/url-params";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const FILTER_LABEL: Record<InboxFilter, string> = {
  all: "All",
  unread: "Unread",
  buying: "Buying",
  selling: "Selling",
};

export type InboxParams = { q: string; filter: InboxFilter; page: number };

export function parseInboxParams(raw: { q?: string; filter?: string; page?: string }): InboxParams {
  const filter = INBOX_FILTERS.includes(raw.filter as InboxFilter) ? (raw.filter as InboxFilter) : "all";
  return { q: (raw.q ?? "").trim(), filter, page: Math.max(1, Number(raw.page) || 1) };
}

/** Inbox query params → a query string that survives moving between threads. */
export function inboxQuery(params: InboxParams, overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    q: params.q || undefined,
    filter: params.filter === "all" ? undefined : params.filter,
    page: params.page > 1 ? String(params.page) : undefined,
    ...overrides,
  };
  return withParams("", {}, values);
}

export type Inbox = Awaited<ReturnType<typeof loadInbox>>;

/** One page of the people list, as the params ask for it. */
export function readInbox(supabase: Supabase, me: string, params: InboxParams): Promise<Inbox> {
  return loadInbox(supabase, me, { filter: params.filter, query: params.q, page: params.page });
}

/**
 * How long ago, coarse and timezone-free — this renders on the server, where
 * a clock time would be the server's zone, not the reader's.
 */
function sinceLabel(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

/**
 * The people list — one row per person, the deals between you as chips.
 * Rendered by both /messages and /messages/[id]: beside the open conversation
 * on desktop, on its own on a phone. The pages draw the head above it
 * (MessagesHead): how many are unread is said there, not on the Unread
 * chip, which has no number (no counts on controls).
 */
export async function InboxPane({
  supabase,
  me,
  params,
  activeId,
  peekId,
  loaded,
}: {
  supabase: Supabase;
  me: string;
  params: InboxParams;
  /** The open conversation (or the order/offer id a new one was opened by). */
  activeId?: string;
  /** The newest, open beside the list on a wide screen without being read. */
  peekId?: string;
  /** The list, when the page has already read it (to pick the peek). */
  loaded?: Inbox;
}) {
  const [inbox, questions] = await Promise.all([
    loaded ?? readInbox(supabase, me, params),
    loadOpenQuestions(supabase),
  ]);
  const base = activeId ? `/messages/${activeId}` : "/messages";
  const untouched = !params.q && params.filter === "all" && params.page === 1;
  const brandNew = untouched && inbox.total === 0 && !inbox.failed;

  return (
    <div className="grid gap-4">
      {questions.length > 0 && (
        <Alert tone="live" ico="?" title={`${questions.length === 5 ? "5+" : questions.length} unanswered question${questions.length === 1 ? "" : "s"} on your listings`}>
          {questions.slice(0, 3).map((q, i) => (
            <span key={q.id}>
              {i > 0 && " · "}
              <TextLink href={`/listings/${q.listingId}#q-${q.id}`}>
                {shortTitle(q.listingTitle)}
              </TextLink>
            </span>
          ))}
          {questions.length > 3 && (
            <>
              {" · "}
              <TextLink href="/listings">
                all →
              </TextLink>
            </>
          )}
        </Alert>
      )}

      {!brandNew && (
        <Finder
          action={base}
          className="!mb-0"
          inputLabel="Search people, parts and messages"
          placeholder="Search people, parts, messages"
          defaultValue={params.q}
          hidden={{ filter: params.filter === "all" ? undefined : params.filter }}
          clearHref={params.q ? `${base}${inboxQuery(params, { q: undefined, page: undefined })}` : undefined}
          refine={(Object.keys(FILTER_LABEL) as InboxFilter[]).map((key) => (
            <FilterLink
              key={key}
              href={`${base}${inboxQuery(params, { filter: key === "all" ? undefined : key, page: undefined })}`}
              selected={params.filter === key}
            >
              {FILTER_LABEL[key]}
            </FilterLink>
          ))}
        />
      )}

      {inbox.failed ? (
        // The block every member list shows for a read that failed, with
        // its one way to try again (the same search, filter and page).
        <EmptyState title="We couldn't load your conversations just now" action={<ButtonLink href={`${base}${inboxQuery(params)}`}>Try again</ButtonLink>}>
          Nothing has changed with them. This page reads them again when you try.
        </EmptyState>
      ) : brandNew ? (
        <EmptyState
          icon="comment"
          title="No conversations yet"
          action={
            <span className="flex flex-wrap justify-center gap-3">
              {/* Nothing here yet: the first step is the one black button. */}
              <ButtonLink variant="live" href="/marketplace">
                Browse the marketplace
              </ButtonLink>
              <ButtonLink href="/listings">
                Your listings
              </ButtonLink>
            </span>
          }
        >
          Make an offer, get one, buy or sell a part — the conversation with that person lands here, one
          thread per person.
        </EmptyState>
      ) : inbox.rows.length === 0 ? (
        // Nothing found under a search or a filter: the way out is a button,
        // as on Orders, Offers and My listings.
        <EmptyState
          title={params.filter === "unread" && !params.q ? "All caught up" : "No matches"}
          action={<ButtonLink href={base}>Show all conversations</ButtonLink>}
        >
          {params.filter === "unread" && !params.q
            ? "Every conversation has been read."
            : "Try a different word or filter."}
        </EmptyState>
      ) : (
        <nav aria-label="Conversations" className="grid">
          {inbox.rows.map((row) => (
            <ConversationRow
              key={row.id}
              href={`/messages/${row.id}${inboxQuery(params)}`}
              active={row.id === activeId || row.id === peekId}
              peek={row.id === peekId}
              name={row.person.name}
              avatar={row.person.avatar}
              when={row.lastAt}
              whenLabel={row.lastAt ? sinceLabel(row.lastAt) : null}
              preview={row.preview}
              unread={row.unread}
              deals={(() => {
                // One line: the deal first in line (an open one before a
                // closed one), and how many more there are between you.
                const [deal] = inboxDeals(row.deals, 1);
                return deal ? (
                  <DealChip plain side={deal.side} title={shortTitle(deal.title)} label={deal.label} tone={deal.tone} more={row.deals.length - 1} />
                ) : undefined;
              })()}
            />
          ))}
        </nav>
      )}

      {!inbox.failed && inbox.total > 0 && (
        <Pagination
          page={params.page}
          hasMore={inbox.hasMore}
          hrefFor={(p) => `${base}${inboxQuery(params, { page: p === 1 ? undefined : String(p) })}`}
        />
      )}
    </div>
  );
}
