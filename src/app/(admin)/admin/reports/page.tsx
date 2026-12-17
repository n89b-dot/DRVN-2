
import { QueueRow, StatusChip } from "@/components/commerce";
import { FilterGroup, FilterLink, PageHead, PageSub, RowList, RowMeta, SheetTabs, Statement } from "@/components/ui";
import { dateSaid } from "@/lib/format";
import { adminUnhideCar } from "@/lib/admin/actions";
import { getReports, REPORTS_PAGE_SIZE, type AdminReportRow } from "@/lib/admin/queries";
import type { ReportReason } from "@/lib/database.types";

import { ActionDialog } from "../_components/action-dialog";
import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";
import { OpenReportsList, REASON_LABEL } from "./open-reports-list";

export const dynamic = "force-dynamic";

function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function OpenReportsPanel({
  rows,
  total,
  page,
  hasMore,
  pagerHref,
}: {
  rows: AdminReportRow[];
  total: number;
  page: number;
  hasMore: boolean;
  pagerHref: (page: number) => string;
}) {
  if (!rows.length) {
    return (
      <ConsoleEmpty
        className="mt-4"
        title="No open reports"
        body="User reports land here for review as they arrive."
      />
    );
  }
  return (
    <>
      {total > rows.length && (
        <RowMeta className="mt-3 !mb-0">
          Showing {page * REPORTS_PAGE_SIZE + 1}–{page * REPORTS_PAGE_SIZE + rows.length} of {total}
        </RowMeta>
      )}
      <OpenReportsList rows={rows} />
      <Pager page={page} hasMore={hasMore} href={pagerHref} prevLabel="← Back" nextLabel="More →" />
    </>
  );
}

function ResolvedReportsPanel({
  rows,
  total,
  page,
  hasMore,
  pagerHref,
}: {
  rows: AdminReportRow[];
  total: number;
  page: number;
  hasMore: boolean;
  pagerHref: (page: number) => string;
}) {
  if (!rows.length) {
    return (
      <ConsoleEmpty
        className="mt-4"
        title="No resolved reports yet"
        body="Reports move here once actioned or dismissed."
      />
    );
  }
  return (
    <>
      {total > rows.length && (
        <RowMeta className="mt-3 !mb-0">
          Showing {page * REPORTS_PAGE_SIZE + 1}–{page * REPORTS_PAGE_SIZE + rows.length} of {total}
        </RowMeta>
      )}
      <RowList className="mt-4">
        {rows.map((r) => (
          <QueueRow
            key={r.id}
            href={r.subjectHref}
            title={`${r.subjectKind}: ${r.subjectLabel}`}
            who={`${REASON_LABEL[r.reason]} · reported by ${r.reporter?.username ?? "deleted account"} · ${dateSaid(r.created_at)}${r.resolution_note ? ` · “${r.resolution_note}”` : ""}`}
            quote={r.detail}
            state={<StatusChip tone="quiet">{r.status.charAt(0).toUpperCase() + r.status.slice(1)}</StatusChip>}
            testId="report-row"
            controls={
              r.subject_type === "car" && r.carHidden ? (
                <ActionDialog
                  action={adminUnhideCar}
                  title="Lift the hold on this build"
                  trigger="Lift hold"
                  hidden={{ report_id: r.id, car_id: r.subject_id }}
                  confirmNote="The owner can make the build public again; it stays private until they do. They're told the hold is lifted."
                  fields={[{ kind: "reason" as const, name: "reason", label: "Reason — for the audit log" }]}
                  submitLabel="Lift hold"
                />
              ) : undefined
            }
          />
        ))}
      </RowList>
      <Pager page={page} hasMore={hasMore} href={pagerHref} prevLabel="← Newer" nextLabel="Older →" />
    </>
  );
}

/**
 * The moderation queue over `reports` (0018) — the capability the
 * prohibited-items policy promises. Actioning happens on the subject
 * (listing takedown, user suspension); this queue records the decision.
 */
export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; reason?: string; page?: string }>;
}) {
  const { view, reason, page: pageParam } = await searchParams;
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const activeReason = Object.keys(REASON_LABEL).includes(reason ?? "")
    ? (reason as ReportReason)
    : undefined;
  const [open, closed] = await Promise.all([
    getReports("open", { reason: activeReason, page }),
    getReports("closed", { reason: activeReason, page }),
  ]);

  // Open reports come oldest first, so the first page's first row is the oldest.
  const oldest = open.total > 0 && open.page === 0 && open.rows[0] ? daysSince(open.rows[0].created_at) : null;

  const pagerHref = (tab: "open" | "resolved") => (target: number) =>
    `/admin/reports?${new URLSearchParams({
      ...(activeReason ? { reason: activeReason } : {}),
      ...(tab === "resolved" ? { view: "resolved" } : {}),
      ...(target > 0 ? { page: String(target) } : {}),
    })}`;

  const linkFor = (r?: string) =>
    `/admin/reports?${new URLSearchParams({
      ...(r ? { reason: r } : {}),
      ...(view === "resolved" ? { view } : {}),
    })}`;

  return (
    <>
      <PageHead
        reveal
        eyebrow="Reports"
        figure={oldest != null ? { value: oldest, unit: oldest === 1 ? "day" : "days", label: "the oldest has waited" } : undefined}
      >
        <Statement size="s">
          {open.total > 0 ? (
            <>
              <strong>{open.total} open,</strong> oldest first.
            </>
          ) : (
            <>
              <strong>Nothing</strong> is waiting.
            </>
          )}
        </Statement>
        <PageSub keep>User-flagged listings, sellers and builds. Silence here is a policy breach left standing.</PageSub>
      </PageHead>

      <FilterGroup ariaLabel="Filter by reason" className="mb-4">
        <FilterLink selected={!activeReason} href={linkFor()}>
          All
        </FilterLink>
        {Object.entries(REASON_LABEL).map(([key, label]) => (
          <FilterLink selected={activeReason === key} key={key} href={linkFor(key)}>
            {label}
          </FilterLink>
        ))}
      </FilterGroup>

      <SheetTabs
        label="Report queues"
        // resolveTab lives in a client module and can't be called here (Next 16).
        initialTab={view === "resolved" ? "resolved" : "open"}
        tabs={[
          {
            key: "open",
            label: "Open",
            panel: (
              <OpenReportsPanel
                rows={open.rows}
                total={open.total}
                page={open.page}
                hasMore={open.hasMore}
                pagerHref={pagerHref("open")}
              />
            ),
          },
          {
            key: "resolved",
            label: "Resolved",
            panel: (
              <ResolvedReportsPanel
                rows={closed.rows}
                total={closed.total}
                page={closed.page}
                hasMore={closed.hasMore}
                pagerHref={pagerHref("resolved")}
              />
            ),
          },
        ]}
      />
    </>
  );
}
