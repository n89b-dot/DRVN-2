
import {
  Badge,
  PageHead,
  PageSub,
  RowList,
  RowMeta,
  RowTitle,
  SectionLabel,
  Statement,
  TextLink,
} from "@/components/ui";
import { requireAdminRead } from "@/lib/admin/guard";
import { getCaseHeadline, listOpsCases, OPS_CASE_ROWS, type OpsCaseRow } from "@/lib/admin/queries";

import { ConsoleEmpty } from "../_components/console-empty";
import { CaseControls } from "./case-controls";

export const dynamic = "force-dynamic";

function days(iso: string): string {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d === 0 ? "today" : `${d}d`;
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

  const [rows, head] = await Promise.all([
    listOpsCases({
      status: view === "resolved" ? "resolved" : undefined,
      kind: kind === "dispute" || kind === "report" ? kind : undefined,
      assignee: view === "mine" ? ctx.userId : undefined,
    }),
    getCaseHeadline(),
  ]);

  // The head, as the Disputes queue draws it: how many are open, how many
  // nobody has claimed, and how long the oldest open one has waited. These
  // are the whole queue's own counts, whatever the filter: the rows are
  // filtered and stop at 100, high priority first.
  const resolved = view === "resolved";
  const filtered = view === "mine" || resolved || Boolean(kind);
  // `new Date()`, the purity lint's house pattern.
  const nowMs = new Date().getTime();
  const oldestDays = head.oldestOpenAt
    ? Math.max(0, Math.floor((nowMs - new Date(head.oldestOpenAt).getTime()) / 86_400_000))
    : null;

  const filters: { key: string; label: string; href: string; active: boolean }[] = [
    { key: "open", label: "Open", href: "/admin/cases", active: !view },
    { key: "mine", label: "Mine", href: "/admin/cases?view=mine", active: view === "mine" },
    {
      key: "resolved",
      label: "Resolved",
      href: "/admin/cases?view=resolved",
      active: view === "resolved",
    },
    {
      key: "disputes",
      label: "Disputes",
      href: `/admin/cases?kind=dispute${view ? `&view=${view}` : ""}`,
      active: kind === "dispute",
    },
    {
      key: "reports",
      label: "Reports",
      href: `/admin/cases?kind=report${view ? `&view=${view}` : ""}`,
      active: kind === "report",
    },
  ];

  return (
    <>
      <PageHead
        reveal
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

      <nav className="jumprow" aria-label="Case filters">
        <SectionLabel>Show</SectionLabel>
        {filters.map((filter) => (
          <TextLink key={filter.key} href={filter.href} current={filter.active}>
            {filter.label}
          </TextLink>
        ))}
      </nav>

      {rows.length === 0 ? (
        filtered ? (
          // A filter that leaves nothing says so: other cases may be open.
          <ConsoleEmpty
            className="mt-4"
            title="Nothing matches"
            body="No case matches what is shown here."
            actionHref="/admin/cases"
            actionLabel="Every open case"
          />
        ) : (
          <ConsoleEmpty
            className="mt-4"
            title="No cases here"
            body="Disputes and reports become cases the moment they open."
          />
        )
      ) : (
        <RowList className="mt-4">
          {rows.map((row: OpsCaseRow) => (
            <div key={row.id} className="jobrow flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="case-row">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={row.kind === "dispute" ? "live" : "warn"}>
                    {row.kind}
                  </Badge>
                  {row.priority === "high" && <Badge tone="danger">High</Badge>}
                  <RowTitle href={row.href} className="truncate">
                    {row.subject}
                  </RowTitle>
                </span>
                <RowMeta as="span">
                  {row.summary.replaceAll("_", " ")} · opened {days(row.openedAt)}
                  {row.assignedName ? ` · claimed by ${row.assignedName}` : " · unclaimed"}
                  {row.labels.length > 0 && ` · ${row.labels.join(", ")}`}
                </RowMeta>
              </span>
              <CaseControls
                caseId={row.id}
                claimedByMe={row.assignedTo === ctx.userId}
                claimed={Boolean(row.assignedTo)}
                priority={row.priority}
                labels={row.labels}
                resolved={row.status === "resolved"}
              />
            </div>
          ))}
        </RowList>
      )}
      {rows.length >= OPS_CASE_ROWS && (
        <RowMeta as="p" className="mt-4">
          The first {OPS_CASE_ROWS}, high priority first, then the oldest.
        </RowMeta>
      )}
    </>
  );
}
