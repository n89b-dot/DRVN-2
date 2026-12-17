import { QueueRow, StatusChip } from "@/components/commerce";
import { FilterGroup, FilterLink, PageHead, PageSub, RowList, Statement } from "@/components/ui";
import { requireAdminRead } from "@/lib/admin/guard";
import { listOpsCases, type OpsCaseRow } from "@/lib/admin/queries";

import { ConsoleEmpty } from "../_components/console-empty";
import { CaseControls } from "./case-controls";

export const dynamic = "force-dynamic";

function waitedDays(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function waited(iso: string): string {
  const d = waitedDays(iso);
  return d === 0 ? "today" : d === 1 ? "1 day" : `${d} days`;
}

/** A case's state, the row's one dot: resolved, high priority, then who has it. */
function caseState(row: OpsCaseRow) {
  if (row.status === "resolved") return <StatusChip tone="quiet">Resolved</StatusChip>;
  if (row.priority === "high") return <StatusChip tone="danger">High priority</StatusChip>;
  return row.assignedTo ? <StatusChip tone="info">Claimed</StatusChip> : <StatusChip tone="warn">Unclaimed</StatusChip>;
}

/**
 * The case queue (brief §K1): disputes and reports as claimable work. Rows
 * come from ops_cases (0046), created and resolved by domain triggers; this
 * page adds the operational grip — claim, priority, labels — and links
 * straight to where the work happens (the order sheet's dossier, the reports
 * queue). Deliberately not a CRM.
 */
export default async function AdminCasesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; kind?: string }>;
}) {
  const { view, kind } = await searchParams;
  const ctx = await requireAdminRead();
  const activeKind = kind === "dispute" || kind === "report" ? kind : undefined;

  const rows = await listOpsCases({
    status: view === "resolved" ? "resolved" : undefined,
    kind: activeKind,
    assignee: view === "mine" ? ctx.userId : undefined,
  });

  const href = (nextView: string | undefined, nextKind: string | undefined) => {
    const params = new URLSearchParams({ ...(nextView ? { view: nextView } : {}), ...(nextKind ? { kind: nextKind } : {}) });
    return `/admin/cases${params.size ? `?${params}` : ""}`;
  };
  const open = view !== "resolved";
  const unclaimed = rows.filter((row) => !row.assignedTo).length;
  const oldest = open && rows.length ? Math.max(...rows.map((row) => waitedDays(row.openedAt))) : null;
  const some = activeKind === "dispute" ? "dispute" : activeKind === "report" ? "report" : "case";

  return (
    <>
      <PageHead
        reveal
        eyebrow="Cases"
        figure={oldest != null ? { value: oldest, unit: oldest === 1 ? "day" : "days", label: "the oldest has waited" } : undefined}
      >
        <Statement size="s">
          {view === "resolved" ? (
            <>
              <strong>{rows.length} resolved</strong> {rows.length === 1 ? some : `${some}s`}.
            </>
          ) : rows.length === 0 ? (
            <>
              <strong>Nothing</strong> {view === "mine" ? "is claimed by you." : "is open."}
            </>
          ) : view === "mine" ? (
            <>
              <strong>{rows.length} claimed by you,</strong> still open.
            </>
          ) : (
            <>
              <strong>{rows.length} open,</strong> {unclaimed === 0 ? "every one claimed" : unclaimed === rows.length ? "none claimed yet" : `${unclaimed} unclaimed`}.
            </>
          )}
        </Statement>
        <PageSub keep>
          Every open dispute and report as a claimable case — claim it so nobody duplicates the investigation, label it so patterns surface, and open the dossier to act.
        </PageSub>
      </PageHead>

      <div className="mb-4 grid gap-3">
        <FilterGroup label="Show" ariaLabel="Which cases">
          <FilterLink selected={!view} href={href(undefined, activeKind)}>
            Open
          </FilterLink>
          <FilterLink selected={view === "mine"} href={href("mine", activeKind)}>
            Mine
          </FilterLink>
          <FilterLink selected={view === "resolved"} href={href("resolved", activeKind)}>
            Resolved
          </FilterLink>
        </FilterGroup>
        <FilterGroup label="Kind" ariaLabel="Filter by kind">
          <FilterLink selected={!activeKind} href={href(view, undefined)}>
            All
          </FilterLink>
          <FilterLink selected={activeKind === "dispute"} href={href(view, "dispute")}>
            Disputes
          </FilterLink>
          <FilterLink selected={activeKind === "report"} href={href(view, "report")}>
            Reports
          </FilterLink>
        </FilterGroup>
      </div>

      {rows.length === 0 ? (
        <ConsoleEmpty
          title="No cases here"
          body="Disputes and reports become cases the moment they open."
        />
      ) : (
        <RowList>
          {rows.map((row) => (
            <QueueRow
              key={row.id}
              href={row.href}
              title={row.subject}
              who={[
                row.kind === "dispute" ? "Dispute" : "Report",
                row.summary.replaceAll("_", " "),
                row.assignedName ? `claimed by ${row.assignedName}` : row.assignedTo ? "claimed" : "unclaimed",
                ...(row.labels.length ? [row.labels.join(", ")] : []),
              ].join(" · ")}
              age={waited(row.openedAt)}
              state={caseState(row)}
              testId="case-row"
              controls={
                <CaseControls
                  caseId={row.id}
                  claimedByMe={row.assignedTo === ctx.userId}
                  claimed={Boolean(row.assignedTo)}
                  priority={row.priority}
                  labels={row.labels}
                  resolved={row.status === "resolved"}
                />
              }
            />
          ))}
        </RowList>
      )}
    </>
  );
}
