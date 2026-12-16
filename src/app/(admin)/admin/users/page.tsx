
import { adminResumeAccountDeletion, adminSuspendUser, adminUnsuspendUser } from "@/lib/admin/actions";
import { deletionBlockerLabel, isDeletionPending } from "@/lib/admin/presentation";
import { ACCOUNT_DELETIONS_PAGE_SIZE, getAccountDeletionCases, searchUsers, USER_STATE_FILTERS, USERS_PAGE_SIZE, type UserStateFilter } from "@/lib/admin/queries";
import { personLabel } from "@/lib/format";

import { ActionDialog } from "../_components/action-dialog";
import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";
import { StatusChip } from "@/components/commerce";
import {
  Block,
  buttonClass,
  DataTable,
  FactText,
  FilterGroup,
  FilterLink,
  HiddenField,
  PageHead,
  RowMeta,
  RowTitle,
  SearchField,
  TileHead,
} from "@/components/ui";

export const dynamic = "force-dynamic";

const DELETION_STATE = {
  temporary_financial_hold: "On hold: money still moving",
  cleanup_pending: "Cleaning up",
  operator_attention: "Needs an operator",
} as const;

function daysSince(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

/**
 * People: search, history at a glance (sales, disputes), suspend/unsuspend.
 * Suspension pauses live stock and hides it from browse (RLS-enforced, 0018);
 * lifting it restores exactly the set the suspension paused. Admin rows are
 * marked and unsuspendable from here — membership itself is SQL-only.
 */
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; state?: string; page?: string; dpage?: string }>;
}) {
  const { q, state, page: pageParam, dpage: deletionPageParam } = await searchParams;
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const deletionPage = Math.max(0, Number.parseInt(deletionPageParam ?? "0", 10) || 0);
  const activeState = (USER_STATE_FILTERS.some((f) => f.key === state)
    ? state
    : "all") as UserStateFilter;
  const [{ rows, total, hasMore }, deletions] = await Promise.all([searchUsers(q, activeState, page), getAccountDeletionCases(deletionPage)]);

  const pagerHref = (target: number) =>
    `/admin/users?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(activeState !== "all" ? { state: activeState } : {}),
      ...(target > 0 ? { page: String(target) } : {}),
      ...(deletionPage > 0 ? { dpage: String(deletionPage) } : {}),
    })}`;
  // The deletion queue pages on its own (dpage), keeping the user search
  // where it was.
  const deletionPagerHref = (target: number) =>
    `/admin/users?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(activeState !== "all" ? { state: activeState } : {}),
      ...(page > 0 ? { page: String(page) } : {}),
      ...(target > 0 ? { dpage: String(target) } : {}),
    })}#deletions`;
  const deletionFrom = deletions.page * ACCOUNT_DELETIONS_PAGE_SIZE;

  return (
    <>
      <PageHead
        reveal
        title="Users"
        sub={<>Suspension pauses a seller&apos;s live stock and blocks new listings; the database enforces both. Admin membership is managed in SQL, never from here.</>}
      />

      {/* N35: every account deletion that hasn't finished, oldest first,
          with who acts next. "Operator attention" used to exist only inside
          the deletion worker. */}
      {deletions.total > 0 && (
        <Block
          as="section"
          id="deletions"
          aria-label="Account deletions not finished"
          className="mb-6"
        >
          <TileHead label="Account deletions not finished" end={<FactText>{deletions.total}</FactText>} />
          {deletions.total > deletions.rows.length && (
            <RowMeta className="mb-2">
              {deletions.rows.length
                ? `Showing ${deletionFrom + 1}–${deletionFrom + deletions.rows.length} of ${deletions.total}`
                : `None on this page · ${deletions.total} in all`}
            </RowMeta>
          )}
          <DataTable
            caption="Account deletions not finished"
            captionHidden
            rows={deletions.rows}
            rowKey={(d) => d.id}
            columns={[
              {
                key: "member",
                head: "Member",
                cell: (d) =>
                  d.userId ? (
                    <RowTitle href={`/admin/users/${d.userId}`} className="block">
                      {d.person ? personLabel(d.person) : "Member"}
                    </RowTitle>
                  ) : (
                    <RowTitle as="span" className="block">Account removed</RowTitle>
                  ),
              },
              {
                key: "state",
                head: "State",
                cell: (d) => (
                  <>
                    <StatusChip tone={d.outcome === "operator_attention" ? "danger" : "warn"}>{DELETION_STATE[d.outcome]}</StatusChip>
                    {deletionBlockerLabel(d.blockerCode) && (
                      <RowMeta as="span" className="block">{deletionBlockerLabel(d.blockerCode)}</RowMeta>
                    )}
                  </>
                ),
              },
              {
                key: "next",
                head: "Next step",
                cell: (d) => (
                  <>
                    {d.nextAction ?? "—"}
                    <RowMeta as="span" className="block">
                      {d.owner ? `On: ${d.owner}` : ""}
                      {d.pendingDecisions.length ? ` · waiting on ${d.pendingDecisions.join(", ")}` : ""}
                      {d.reviewAt ? ` · review by ${new Date(d.reviewAt).toLocaleDateString()}` : ""}
                      {d.retainUntil ? ` · keys kept until ${new Date(d.retainUntil).toLocaleDateString()}` : ""}
                    </RowMeta>
                    {d.job?.status === "failed" && (
                      <RowMeta as="span" className="block">
                        The worker gave up after {d.job.attempts} tries{d.job.lastError ? `: ${d.job.lastError}` : ""}
                      </RowMeta>
                    )}
                      {d.resumable && d.userId && (
                        <div className="mt-2">
                          <ActionDialog
                            action={adminResumeAccountDeletion}
                            title="Resume this deletion"
                            trigger="Resume deletion"
                            triggerClassName={buttonClass("quiet")}
                            hidden={{ user_id: d.userId }}
                            confirmNote={
                              d.job?.status === "failed"
                                ? "Puts the deletion back in the worker's queue with its attempts reset. Fix what stopped it first (the error above); it comes back here if the cause remains. Every hold check runs again, and a member whose data is already removed is never let back in."
                                : "The order that held this deletion has settled. This puts the deletion back in the worker's queue to finish. If anything still holds it, it pauses again with the account kept disabled."
                            }
                            fields={[{ kind: "reason", placeholder: "e.g. Refund on the held order completed; Stripe customer checked" }]}
                            submitLabel="Queue again"
                          />
                        </div>
                      )}
                  </>
                ),
              },
              {
                key: "asked",
                head: "Asked",
                cell: (d) => (
                  <>
                    {new Date(d.requestedAt).toLocaleDateString()}
                    <RowMeta as="span" className="block">{daysSince(d.requestedAt)}</RowMeta>
                  </>
                ),
              },
            ]}
          />
          <Pager
            page={deletions.page}
            hasMore={deletions.hasMore}
            href={deletionPagerHref}
            prevLabel="← Older cases"
            nextLabel="Newer cases →"
          />
        </Block>
      )}

      <div className="mb-4 grid gap-3">
        <form method="get" role="search">
          <SearchField label="Search users" defaultValue={q ?? ""} placeholder="Username or display name…" />
          {activeState !== "all" && <HiddenField name="state" value={activeState} />}
        </form>

        <FilterGroup label="State" ariaLabel="Filter by state">
          {USER_STATE_FILTERS.map((f) => (
          <FilterLink selected={activeState === f.key} key={f.key} href={`/admin/users?${new URLSearchParams({
              ...(q ? { q } : {}),
              ...(f.key !== "all" ? { state: f.key } : {}),
            })}`}>
            {f.label}
          </FilterLink>
        ))}
        </FilterGroup>
      </div>

      {rows.length ? (
        <>
        <RowMeta className="mb-2">
          {total} user{total === 1 ? "" : "s"}
          {total > rows.length &&
            ` · showing ${page * USERS_PAGE_SIZE + 1}–${page * USERS_PAGE_SIZE + rows.length}`}
        </RowMeta>
        <DataTable
          caption="Users"
          captionHidden
          rows={rows}
          rowKey={(u) => u.id}
          columns={[
            {
              key: "user",
              head: "User",
              cell: (u) => (
                <>
                  <RowTitle href={`/admin/users/${u.id}`} className="block">
                    {personLabel(u)}
                  </RowTitle>
                  <RowMeta as="span">
                    @{u.username ?? "—"} · joined {new Date(u.createdAt).toLocaleDateString()}
                    {u.isAdmin && " · console admin"}
                  </RowMeta>
                  {u.suspendedAt && u.suspendedReason && (
                    <RowMeta as="span" className="mt-1 block">
                      “{u.suspendedReason}”
                    </RowMeta>
                  )}
                </>
              ),
            },
            { key: "listings", head: "Listings", numeric: true, cell: (u) => u.listingCount || "—" },
            { key: "sales", head: "Sales", numeric: true, cell: (u) => u.saleCount || "—" },
            { key: "disputes", head: "Disputes", numeric: true, cell: (u) => u.disputeCount || "—" },
            { key: "payouts", head: "Payouts", dim: true, cell: (u) => (u.payoutsEnabled ? "Enabled" : "Not set up") },
            {
              key: "state",
              head: "State",
              cell: (u) =>
                u.suspendedAt && isDeletionPending(u.suspendedReason) ? (
                  <StatusChip tone="warn">Deleting</StatusChip>
                ) : u.suspendedAt ? (
                  <StatusChip tone="danger">Suspended</StatusChip>
                ) : (
                  <StatusChip tone="ok">Active</StatusChip>
                ),
            },
          ]}
          actionHead="Actions"
          action={(u) =>
          u.isAdmin || (u.suspendedAt && isDeletionPending(u.suspendedReason)) ? (
            <RowMeta as="span">—</RowMeta>
          ) : u.suspendedAt ? (
            <ActionDialog
              action={adminUnsuspendUser}
              title={`Lift suspension — ${u.username ?? u.id.slice(0, 8)}`}
              trigger="Unsuspend"
              triggerClassName={buttonClass("quiet")}
              hidden={{ user_id: u.id }}
              confirmNote="Clears the suspension and reactivates the listings it paused."
              fields={[{ kind: "reason" }]}
              submitLabel="Lift suspension"
            />
          ) : (
            <ActionDialog
              action={adminSuspendUser}
              title={`Suspend ${u.username ?? u.id.slice(0, 8)}`}
              trigger="Suspend"
              triggerClassName={buttonClass("quiet")}
              hidden={{ user_id: u.id }}
              confirmNote="Pauses their live listings, hides their stock from browse, and blocks new listings. Existing orders are unaffected — resolve those individually."
              fields={[{ kind: "reason" }]}
              submitLabel="Suspend user"
            />
          )
          }
        />
        <Pager page={page} hasMore={hasMore} href={pagerHref} />
        </>
      ) : (
        <ConsoleEmpty
          title="No users match"
          body="Try a different search, or widen the state filter."
          actionHref="/admin/users"
          actionLabel="Clear the search"
        />
      )}
    </>
  );
}
