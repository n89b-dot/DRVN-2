import { QueueRow, StatusChip } from "@/components/commerce";
import {
  FilterGroup,
  FilterLink,
  Narrowing,
  PageHead,
  PageSub,
  RowList,
  RowMeta,
  Statement,
} from "@/components/ui";
import { requireAdminRead } from "@/lib/admin/guard";
import { getCaseHeadline, listOpsCases, OPS_CASE_ROWS, type OpsCaseRow } from "@/lib/admin/queries";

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

  const [rows, head] = await Promise.all([
    listOpsCases({
      status: view === "resolved" ? "resolved" : undefined,
      kind: activeKind,
      assignee: view === "mine" ? ctx.userId : undefined,
    }),
    getCaseHeadline(),
  ]);

  // The head, as the Disputes queue draws it: how many are open, how many
  // nobody has claimed, and how long the oldest open one has waited. These
  // are the whole queue's own counts, whatever the filter: the rows are
  // filtered and stop at OPS_CASE_ROWS, high priority first.
  const resolved = view === "resolved";
  const filtered = view === "mine" || resolved || Boolean(activeKind);
  const oldestDays = head.oldestOpenAt ? waitedDays(head.oldestOpenAt) : null;

  const href = (nextView: string | undefined, nextKind: string | undefined) => {
    const params = new URLSearchParams({ ...(nextView ? { view: nextView } : {}), ...(nextKind ? { kind: nextKind } : {}) });
    return `/admin/cases${params.size ? `?${params}` : ""}`;
  };

  return (
    <>
      <PageHead
        eyebrow="Cases"
        figure={
          !resolved && oldestDays != null
            ? { value: oldestDays, unit: oldestDays === 1 ? "day" : "days", label: "the oldest has waited" }
            : undefined
        }
      >
        <Statement size="s">
          {resolved ? (
            <>
              <strong>{head.resolved} resolved.</strong>
            </>
          ) : head.open > 0 ? (
            <>
              <strong>{head.open} open,</strong> {head.unclaimed === 0 ? "all claimed" : `${head.unclaimed} unclaimed`}.
            </>
          ) : (
            <>
              <strong>Nothing</strong> is open.
            </>
          )}
        </Statement>
        <PageSub keep>
          Every open dispute and report as a claimable case. Claim it so nobody duplicates the investigation, label it so patterns surface, and open the dossier to act.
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
        filtered ? (
          // A filter that leaves nothing says so: other cases may be open.
          <ConsoleEmpty
            title="Nothing matches"
            body="No case matches what is shown here."
            actionHref="/admin/cases"
            actionLabel="Every open case"
          />
        ) : (
          <ConsoleEmpty
            title="No cases here"
            body="Disputes and reports become cases the moment they open."
          />
        )
      ) : (
        <Narrowing keep="admin-cases">
          <RowList>
            {rows.map((row) => (
              <QueueRow
                key={row.id}
                itemKey={row.id}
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
        </Narrowing>
      )}
      {rows.length >= OPS_CASE_ROWS && (
        <RowMeta as="p" className="mt-4">
          The first {OPS_CASE_ROWS}, high priority first, then the oldest.
        </RowMeta>
      )}
    </>
  );
}
