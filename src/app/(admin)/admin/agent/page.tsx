import { StatusChip } from "@/components/commerce";
import {
  Alert,
  Badge,
  Block,
  Button,
  ButtonLink,
  Deck,
  FieldRow,
  KeyValueTable,
  MetricCard,
  PageHead,
  PageSub,
  RowMeta,
  SettingGroup,
  SettingRow,
  Statement,
  TextField,
  TileHead,
} from "@/components/ui";
import { adminReadClient, requireAdminRead } from "@/lib/admin/guard";
import { pagedRows } from "@/lib/supabase/paged-rows";
import {
  AGENT_MEASURES,
  approximationNote,
  explainReading,
  formatReading,
  MEASURE_MIN_SAMPLE,
  readMeasure,
  STATUS_TEXT,
} from "@/lib/agent/measures";
import { alertsToRaise, type AgentHealth } from "@/lib/agent/monitor";

import { setAgentSpendLimits } from "./actions";
import { AgentActionForm, AgentStepDialog } from "./agent-admin-forms";
import { AgentSwitchForm } from "./agent-switch-form";
import { killHeadline, readKillState } from "./kill-state";
import { AGENT_SWITCH_SCOPES, switchLabel } from "./switches";

export const dynamic = "force-dynamic";

/** The 7 UTC days of the measures window, oldest first. */
function measureWindowDays(): string[] {
  const now = Date.now();
  return Array.from({ length: 7 }, (_, index) => new Date(now - (6 - index) * 86_400_000).toISOString().slice(0, 10));
}

/** Measures with a number behind them, and those without (unavailable or not computed). */
const COMPUTED_MEASURES = AGENT_MEASURES.filter((def) => def.basis.kind === "computed" || def.basis.kind === "approximation");
const UNMEASURED = AGENT_MEASURES.filter((def) => def.basis.kind === "unavailable_instrumentation" || def.basis.kind === "missing_computation");

const AGENTS_BETA_STEPS = [
  { step: "seller", label: "A3a · Seller negotiation", what: "Let DRVN handle offers, opened from Selling, with “via agent” on the offer history." },
  { step: "buyer", label: "A3b · Buyer negotiation", what: "Negotiate for me on listings whose total is known before checkout." },
  { step: "chat", label: "A3c · Chat", what: "The model for the first time: setting up and checking negotiations in words." },
  { step: "jobs", label: "A3d · More jobs", what: "List parts that came off, paste a build, listing from photos." },
] as const;

const HEALTH_LABEL: Record<string, string> = {
  stuck_tasks: "Tasks working with nothing queued",
  stale_jobs: "Jobs waiting too long",
  repeated_decisions: "Tasks deciding the same turn again",
  permission_denied_1h: "Refused writes, last hour",
  model_errors_1h: "Model errors, last hour",
  dead_jobs_24h: "Jobs given up on, last day",
};

/**
 * The agent's controls: beta steps, kill switches, spend caps, health and
 * the measures (A2, and the plan's "admin controls" and "measuring the
 * agent"). Ids, states, counts and aggregates only: one member's agent is
 * on its own page (/admin/agent/members/[id]), and their chat only through
 * the audited gate there (agent-data-rules.md §1).
 * Pausing never changes an offer or order already made; the reconciliation
 * steps are in docs/production-runbook.md §13c.
 */
export default async function AdminAgentPage() {
  const context = await requireAdminRead();
  const admin = await adminReadClient();
  const days = measureWindowDays();
  const since = days[0];
  const [controls, health, steps, limits, spend, metrics] = await Promise.all([
    // N718: every live control, paged. Past PostgREST's 1,000 rows a single
    // read could drop the global switch and show "Running" while paused.
    pagedRows<{ id: string; scope: string; subject_id: string | null; reason: string | null; set_at: string }, "id">(
      (after, size) => {
        const query = admin.from("agent_controls").select("id, scope, subject_id, reason, set_at").is("cleared_at", null).order("id").limit(size);
        return after === null ? query : query.gt("id", after);
      },
      "id",
    ).then(({ rows, error }) => ({ data: rows && [...rows].sort((a, b) => (a.set_at < b.set_at ? 1 : a.set_at > b.set_at ? -1 : 0)), error })),
    admin.rpc("agent_health"),
    admin.from("agent_beta_steps").select("step, open, changed_at, reason"),
    admin.from("agent_spend_limits").select("per_member_daily_usd, global_daily_usd, global_monthly_usd").maybeSingle(),
    admin.rpc("agent_spend_allowed", { p_owner: "00000000-0000-0000-0000-000000000000" }),
    admin.from("agent_metrics_daily").select("day, scope, measure, value, sample").gte("day", since).order("day"),
  ]);
  const stepOpen = new Map((steps.data ?? []).map((row) => [row.step, row]));
  // A failed read is "couldn't read", never $0.00 spent or a $0.00 cap, and
  // nothing compares an unread figure with a cap.
  const spent = (key: "global_usd" | "month_usd") => {
    const value = spend.error ? undefined : (spend.data as Record<string, unknown> | null)?.[key];
    return typeof value === "number" ? value : null;
  };
  const globalSpend = spent("global_usd");
  const monthSpend = spent("month_usd");
  // The caps are one seeded row: none back means the read was refused or
  // went wrong, never that there are no caps.
  const capsKnown = !limits.error && limits.data != null;
  const computedDays = new Set((metrics.data ?? []).map((row) => row.day));
  const rowOf = (day: string, scope: string, measure: string) =>
    (metrics.data ?? []).find((row) => row.day === day && row.scope === scope && row.measure === measure);
  // A failed read is "unknown", never "nothing is paused" (R-audit-killstate):
  // the page offers no Pause or Lift until the switches load.
  const kill = readKillState(controls);
  const headline = killHeadline(kill);
  const stepsKnown = !steps.error;
  const counts = health.data as unknown as AgentHealth | null;
  const alerts = counts ? alertsToRaise(counts) : [];
  const canAct = context.role === "admin";

  const usd = (value: number) => `$${value.toFixed(2)}`;
  /** A cap as the database keeps it: unread, not set, or its amount. */
  const cap = (value: number | null | undefined) =>
    !capsKnown ? "Couldn't read" : value == null ? "Not set" : usd(Number(value));
  /** "of $50.00 a day" under a figure, only when the cap is known. */
  const ofCap = (value: number | null | undefined, per: string) =>
    !capsKnown ? "The cap couldn't be read" : value == null ? "No cap set" : `of ${usd(Number(value))}${per}`;
  const targeted = kill.known ? kill.targeted.length : null;

  return (
    <>
      <PageHead eyebrow="Agent">
        <Statement size="s">
          <strong>{headline.label}.</strong>{" "}
          {targeted == null
            ? "Couldn't read the switches."
            : targeted === 0
              ? "No member, mandate, listing or account is paused."
              : `${targeted === 1 ? "One targeted pause" : `${targeted} targeted pauses`}.`}
        </Statement>
        <PageSub keep>
          Pause the agent for everyone, one side, one member, mandate, listing or account. Offers and orders already made stay exactly as they are.
        </PageSub>
      </PageHead>

      {!kill.known ? (
        <Alert tone="live" role="alert" title="Kill switch state unknown" className="mb-8">
          Couldn&apos;t read the kill switches, so this page can&apos;t say whether the agent is running or paused. Pausing and
          lifting are off until they load.{" "}
          <ButtonLink href="/admin/agent" variant="ghost">
            Reload
          </ButtonLink>
        </Alert>
      ) : null}
      {health.error || steps.error ? (
        <RowMeta role="alert" className="mb-8">
          Couldn&apos;t read {health.error ? "the agent's health" : "the beta steps"}. Reload to try again.
        </RowMeta>
      ) : null}

      <Deck as="section" layout="figures" aria-label="Agent at a glance" className="mb-8">
        <MetricCard label="Health" value={counts ? (alerts.length ? String(alerts.length) : "Clear") : "—"} blank={!counts}>
          <RowMeta>{counts ? (alerts.length ? "to look at" : "nothing stuck or failing") : "Couldn't read"}</RowMeta>
        </MetricCard>
        <MetricCard label="Model spend, today" value={globalSpend == null ? "—" : usd(globalSpend)} blank={globalSpend == null}>
          <RowMeta>{globalSpend == null ? "Couldn't read" : ofCap(limits.data?.global_daily_usd, " a day")}</RowMeta>
        </MetricCard>
        <MetricCard label="This month" value={monthSpend == null ? "—" : usd(monthSpend)} blank={monthSpend == null}>
          <RowMeta>{monthSpend == null ? "Couldn't read" : ofCap(limits.data?.global_monthly_usd, "")}</RowMeta>
        </MetricCard>
      </Deck>

      <div className="mb-8 grid gap-8">
        <SettingGroup label="Everyone and each side">
          {AGENT_SWITCH_SCOPES.filter((item) => ["all", "seller", "buyer"].includes(item.scope)).map((item) => {
            if (!kill.known) {
              return (
                <SettingRow key={item.scope} title={item.label} value={`${item.stops} State unknown.`} control={<StatusChip tone="warn">Unknown</StatusChip>} />
              );
            }
            const on = kill.isOn(item.scope);
            return (
              <SettingRow
                key={item.scope}
                testId={`agent-switch-${item.scope}`}
                title={item.label}
                value={`${item.stops} ${on ? "Paused." : "Running."}`}
                control={canAct ? <AgentSwitchForm scope={item.scope} on={!on} /> : <StatusChip tone={on ? "danger" : "ok"}>{on ? "Paused" : "Running"}</StatusChip>}
              />
            );
          })}
        </SettingGroup>

        <SettingGroup label="Targeted switches">
          {!kill.known ? (
            <SettingRow title="Members, mandates, listings and accounts" value="Couldn't read which are paused." />
          ) : kill.targeted.length ? (
            kill.targeted.map((row) => (
              <SettingRow
                key={row.id}
                title={switchLabel(row.scope)}
                value={`${row.subject_id} · ${row.reason}`}
                control={canAct ? <AgentSwitchForm scope={row.scope as never} subject={row.subject_id!} on={false} /> : <StatusChip tone="danger">Paused</StatusChip>}
              />
            ))
          ) : (
            <SettingRow title="Members, mandates, listings and accounts" value="No member, mandate, listing or account is paused." />
          )}
          {canAct && kill.known ? (
            <SettingRow title="Pause one" value="A member, a mandate, a listing or an account, by its id." control={<AgentSwitchForm add on />} />
          ) : null}
        </SettingGroup>

        <SettingGroup label="Beta steps">
          {AGENTS_BETA_STEPS.map((item) => {
            const open = Boolean(stepOpen.get(item.step)?.open);
            return (
              <SettingRow
                key={item.step}
                testId={`beta-step-${item.step}`}
                title={item.label}
                value={`${stepsKnown ? (open ? "Open" : "Closed") : "State unknown"} · ${item.what}`}
                control={
                  !stepsKnown ? (
                    <StatusChip tone="warn">Unknown</StatusChip>
                  ) : canAct ? (
                    <AgentStepDialog step={item.step} label={item.label} open={open} />
                  ) : (
                    <StatusChip tone={open ? "ok" : "quiet"}>{open ? "Open" : "Closed"}</StatusChip>
                  )
                }
              />
            );
          })}
        </SettingGroup>
        <RowMeta className="-mt-4">
          Opening a step shows its controls to every member; AGENTS_BETA must also be on in this environment. Whether the agent acts is still the
          kill switches&apos; call above.
        </RowMeta>
      </div>

      <Deck layout="split" className="mb-8">
        <Block as="section" aria-label="Model spend">
          <TileHead label="Model spend caps" />
          <KeyValueTable
            rows={[
              {
                label: "Spent this month",
                value:
                  monthSpend == null
                    ? "Couldn't read"
                    : `${usd(monthSpend)}${capsKnown && limits.data?.global_monthly_usd != null ? ` of ${usd(Number(limits.data.global_monthly_usd))}` : ""}`,
              },
              { label: "Everyone, per month", value: cap(limits.data?.global_monthly_usd) },
              { label: "Everyone, per day", value: cap(limits.data?.global_daily_usd) },
              { label: "Per member, per day", value: cap(limits.data?.per_member_daily_usd) },
            ]}
          />
          <RowMeta className="mt-3">
            A call past any cap is refused before the model is called. That covers listing import, a mod added from a shop link, and the agent. When the month&apos;s cap is reached an alert is sent once, and nothing calls the model until the cap is raised here or the month ends (UTC). Usage is stored per model call (model, tokens, cost), never the conversation.
          </RowMeta>
          {canAct && !capsKnown ? (
            // Saving over caps nobody could read would set them blind.
            <RowMeta role="alert" className="mt-4">
              The caps couldn&apos;t be read, so they can&apos;t be changed until they load. Reload to try again.
            </RowMeta>
          ) : canAct ? (
            <div className="mt-4">
              <AgentActionForm
                action={setAgentSpendLimits}
                id="agent-spend"
                hidden={{}}
                fields={
                  <FieldRow>
                    <TextField id="agent-spend-member" name="member_usd" label="Per member, $ a day" inputMode="decimal" defaultValue={String(limits.data?.per_member_daily_usd ?? "")} required />
                    <TextField id="agent-spend-global" name="global_usd" label="Everyone, $ a day" inputMode="decimal" defaultValue={String(limits.data?.global_daily_usd ?? "")} required />
                    <TextField id="agent-spend-monthly" name="monthly_usd" label="Everyone, $ a month" inputMode="decimal" defaultValue={String(limits.data?.global_monthly_usd ?? "")} required />
                  </FieldRow>
                }
                submitLabel="Save caps"
                pendingLabel="Saving…"
              />
            </div>
          ) : null}
        </Block>

        <div className="grid grid-cols-1 gap-8 content-start">
          <Block as="section" aria-label="Health">
            <TileHead label="Health" />
            <KeyValueTable
              rows={Object.entries(HEALTH_LABEL).map(([key, label]) => ({ label, value: String(counts?.[key as keyof AgentHealth] ?? "—") }))}
            />
            <RowMeta className="mt-3">
              Before lifting a pause, see docs/production-runbook.md §13c: run the outbox reconcile once and check these settle to zero.
            </RowMeta>
          </Block>

          <Block as="section" aria-label="One member's agent">
            <TileHead label="One member's agent" />
            <RowMeta className="mb-3">
              Their limits, tasks, record and approvals, read-only. Their chat opens only for an abuse report or a dispute, audited.
            </RowMeta>
            <form action="/admin/agent/members" method="get" className="grid gap-3">
              <TextField id="agent-member-id" name="id" label="Member id" required autoComplete="off" />
              <Button type="submit" className="justify-self-start">
                Open
              </Button>
            </form>
          </Block>
        </div>
      </Deck>

      <Block as="section" aria-label="Measures" className="mb-8">
        <TileHead label="Measures, last 7 days" end={<RowMeta as="span">aggregates · under {MEASURE_MIN_SAMPLE} cases suppressed</RowMeta>} />
        {metrics.error ? (
          <Alert tone="live" role="alert" title="Measures couldn't be read" className="mb-4">
            agent_metrics_daily didn&apos;t load, so no day is shown as measured. Reload to try again.
          </Alert>
        ) : (
          <div className="overflow-x-auto">
            <table className="spec w-full">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  {days.map((day) => (
                    <th key={day} scope="col">{day.slice(5)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPUTED_MEASURES.map((def) => {
                  const note = approximationNote(def);
                  return (
                    <tr key={`${def.scope}:${def.measure}`}>
                      <th scope="row" title={note ? `${def.definition} Approximation: ${note}` : def.definition}>
                        {def.label}
                        {def.role === "gate" ? <Badge className="ml-2">Gate</Badge> : null}
                        {note ? <Badge className="ml-2">approx.</Badge> : null}
                      </th>
                      {days.map((day) => {
                        const row = rowOf(day, def.scope, def.measure);
                        const reading = readMeasure(
                          def,
                          row ? { value: row.value == null ? null : Number(row.value), sample: row.sample } : undefined,
                          computedDays.has(day),
                        );
                        return (
                          <td key={day} title={explainReading(reading)} data-status={reading.status}>
                            {formatReading(def, reading)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <RowMeta className="mt-3">
          A number is shown only when it was measured. {STATUS_TEXT.insufficient_sample}: fewer than {MEASURE_MIN_SAMPLE} cases. {STATUS_TEXT.missing_computation}: the agent job hasn&apos;t computed that day. Hover a cell for why.
        </RowMeta>

        <RowMeta as="h3" className="mt-6 mb-2">Approximations</RowMeta>
        <KeyValueTable
          rows={COMPUTED_MEASURES.flatMap((def) => {
            const note = approximationNote(def);
            return note ? [{ label: def.label, value: note }] : [];
          })}
        />

        <RowMeta as="h3" className="mt-6 mb-2">Not measured</RowMeta>
        <KeyValueTable
          rows={UNMEASURED.map((def) => {
            const reading = readMeasure(def, undefined, false);
            return { label: def.label, value: `${formatReading(def, reading)}. ${explainReading(reading)}` };
          })}
        />
        <RowMeta
          className="mt-3"
        >Definitions: docs/site/agent-measures.md. Hover a measure for its definition.</RowMeta>
      </Block>
    </>
  );
}
