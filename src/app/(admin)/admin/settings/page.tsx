import { cookies } from "next/headers";

import { Rv } from "@/components/livesheet";
import {
  AUDIT_PAGE_SIZE,
  DISPUTE_SLA_DAYS,
  ORDERS_PAGE_SIZE,
  getAdminRoster,
  getWorkerJobs,
  type WorkerJobRow,
} from "@/lib/admin/queries";
import { resolvePaymentsMode, type PaymentsMode } from "@/lib/env";
import { cx } from "@/lib/format";

import { TestAlertButton, ThemeSetting } from "./settings-controls";
import { Badge, type BadgeTone, Block, RowMeta, RowTitle, SectionLabel } from "@/components/ui";

export const dynamic = "force-dynamic";

/** The five events the webhook carries — mirrored from lib/admin/alerts.ts. */
const ALERT_TRIGGERS = [
  "dispute over SLA",
  "dispute escalated",
  "auto-refund failed",
  "recovery case opened",
  "transfer stuck",
];

/** Each background job in the words an operator would use for it. */
const JOB_LABEL: Record<string, string> = {
  expiries: "Release expired holds",
  captures: "Confirm captured payments",
  transfers: "Pay out sellers",
  transferReconciliation: "Reconcile payouts",
  refunds: "Finish interrupted refunds",
  labelVoids: "Void unused shipping labels, register carrier tracking",
  returns: "Advance return timers",
  disputes: "Dispute deadlines and auto-refunds",
  payoutDeadlines: "Payout setup deadline (14 days)",
  orderEmails: "Order emails",
  alerts: "Deliver admin alerts",
  receipts: "Send guest receipts",
  analytics: "Purchase analytics",
  search: "Search index",
  deletions: "Account deletions and exports",
  savedSearches: "Saved-search and followed-seller notices",
  savedSearchDigests: "Saved-search email digests",
  media: "Clean up unused uploads",
  deliveryAutoConfirm: "Auto-confirm untracked deliveries",
};

function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

function JobRow({ job }: { job: WorkerJobRow }) {
  const failedLast = Boolean(
    job.lastFailure && (!job.lastSuccess || job.lastFailure > job.lastSuccess)
  );
  const desc = job.disabled
    ? "Switched off in this environment."
    : job.lastSuccess
      ? `Last ran ${ago(job.lastSuccess)}${failedLast && job.lastFailure ? ` · last attempt failed ${ago(job.lastFailure)}` : ""}.`
      : job.lastFailure
        ? `Never succeeded · last attempt failed ${ago(job.lastFailure)}.`
        : "Has never run.";
  const [tone, label]: [BadgeTone, string] = job.disabled
    ? ["muted", "off"]
    : job.stale
      ? ["live", job.lastSuccess ? "overdue" : "never ran"]
      : failedLast
        ? ["warn", "retrying"]
        : ["ok", "running"];
  return (
    <Setting name={JOB_LABEL[job.family] ?? job.family} desc={desc}>
      <Badge tone={tone}>{label}</Badge>
    </Setting>
  );
}

function Setting({
  name,
  desc,
  children,
}: {
  name: string;
  desc: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="setrow">
      <div className="min-w-0">
        <p className="setrow__name">{name}</p>
        <p className="setrow__desc">{desc}</p>
      </div>
      {children && <div className="setrow__ctl">{children}</div>}
    </div>
  );
}

/**
 * Console settings — honest about where each dial actually lives. Two things
 * are settable from a browser (theme, test alert); the rest is deliberately
 * read-only with its real home named, because SLA windows live in code
 * review, secrets live in the deploy environment, and admin keys live in
 * SQL. A settings page that pretended otherwise would be a second, less
 * audited way to run the marketplace.
 */
export default async function AdminSettingsPage() {
  const [roster, jar, jobs] = await Promise.all([getAdminRoster(), cookies(), getWorkerJobs()]);
  const night = jar.get("ls-theme")?.value === "night";

  const webhookUrl = process.env.ADMIN_ALERT_WEBHOOK_URL;
  let webhookHost: string | null = null;
  if (webhookUrl) {
    try {
      webhookHost = new URL(webhookUrl).hostname;
    } catch {
      webhookHost = "configured (unparseable URL)";
    }
  }

  // Env-derived ops state — booleans and the resolved mode only, never the
  // values themselves. resolvePaymentsMode can throw on a fatal shape (e.g.
  // PAYMENTS_MODE=stripe with no secret key); a settings page is exactly the
  // wrong place to crash over that, so it's caught and surfaced as a row.
  let paymentsMode: PaymentsMode | null = null;
  let paymentsModeError: string | null = null;
  try {
    paymentsMode = resolvePaymentsMode();
  } catch (error) {
    paymentsModeError = error instanceof Error ? error.message : "Could not resolve payments mode.";
  }
  const monitoringConfigured = Boolean(process.env.SENTRY_DSN);
  // The key's prefix says test or live; the value itself is never shown.
  const stripeTestKey = (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_");
  const cronSecretConfigured = Boolean(process.env.CRON_SECRET);
  const overdueJobs = jobs?.filter((job) => job.stale).length ?? 0;

  return (
    <>
      <Rv as="header" className="pagehead">
        <h1>Settings</h1>
        <p className="pagehead__sub">
          What the console can change from here, and where everything else is really managed.
          Operational dials deliberately live in code, env, and SQL — not behind a form.
        </p>
      </Rv>

      <div className="deck deck--two mb-8">
        <Block as="section" aria-label="Appearance">
          <SectionLabel>Appearance</SectionLabel>
          <Setting name="Theme" desc="This browser only — stored as a cookie, shared with the product app.">
            <ThemeSetting initialNight={night} />
          </Setting>
        </Block>

        <Block as="section" aria-label="Alerts">
          <SectionLabel>Alerts</SectionLabel>
          <Setting
            name="Webhook"
            desc={
              webhookHost
                ? `Delivering to ${webhookHost} — Slack-compatible JSON.`
                : "Not configured. Set ADMIN_ALERT_WEBHOOK_URL in the deploy environment; until then alerts are recorded in the outbox but sent nowhere."
            }
          >
            <Badge tone={webhookHost ? "ok" : "warn"}>
              {webhookHost ? "configured" : "off"}
            </Badge>
          </Setting>
          <Setting name="Triggers" desc={ALERT_TRIGGERS.join(" · ")} />
          <Setting name="Delivery check" desc="Posts a harmless test message down the webhook.">
            <TestAlertButton configured={Boolean(webhookHost)} />
          </Setting>
        </Block>
      </div>

      <Block as="section" aria-label="Background jobs" className="mb-8">
        <SectionLabel>Background jobs</SectionLabel>
        <RowMeta className="mb-2">
          {!cronSecretConfigured
            ? "CRON_SECRET is unset, so the scheduler can't run any job. Set it in the deploy environment."
            : jobs === null
              ? "Couldn't read job history. Reload to try again."
              : overdueJobs
                ? `${overdueJobs} ${overdueJobs === 1 ? "job is" : "jobs are"} overdue — holds, payouts or alerts may be stuck. On a local dev server, run scripts/dev-jobs.sh (see its header).`
                : "Every job has run on schedule."}
        </RowMeta>
        {jobs?.map((job) => <JobRow key={job.family} job={job} />)}
      </Block>

      <div className="deck deck--two mb-8">
        <Block as="section" aria-label="Operations">
          <SectionLabel>Operations</SectionLabel>
          <Setting
            name="Payments mode"
            desc={
              paymentsModeError
                ? "Could not resolve — misconfigured. Fix in the deploy environment; see the exact rule in src/lib/env.ts (resolvePaymentsMode)."
                : paymentsMode === "stripe"
                  ? stripeTestKey
                    ? "Stripe in TEST mode — test cards only, no real money moves."
                    : "Live Stripe integration — real charges, real transfers."
                  : "Stub provider — no real money moves. Fine for dev, refused in production without an explicit override."
            }
          >
            {paymentsModeError ? (
              <Badge tone="live">error</Badge>
            ) : (
              <Badge tone={paymentsMode === "stripe" && !stripeTestKey ? "ok" : "warn"}>
                {paymentsMode === "stripe" && stripeTestKey ? "stripe test" : paymentsMode}
              </Badge>
            )}
          </Setting>
          <Setting
            name="Alert destination"
            desc={
              webhookHost
                ? "ADMIN_ALERT_WEBHOOK_URL is set — see Alerts above for delivery detail."
                : "Not configured — alerts are recorded in the outbox but sent nowhere."
            }
          >
            <Badge tone={webhookHost ? "ok" : "warn"}>
              {webhookHost ? "configured" : "not configured"}
            </Badge>
          </Setting>
          <Setting
            name="Monitoring (Sentry)"
            desc={
              monitoringConfigured
                ? "SENTRY_DSN is set — errors and captured messages ship there."
                : "SENTRY_DSN is unset — errors log to the platform's own logs only. Required for live-money production (validatePaymentsEnv)."
            }
          >
            <Badge tone={monitoringConfigured ? "ok" : "warn"}>
              {monitoringConfigured ? "configured" : "not configured"}
            </Badge>
          </Setting>
          <RowMeta className="mt-3">
            Read-only, booleans and resolved mode only — no secret values are ever displayed here.
          </RowMeta>
        </Block>

        <Block as="section" aria-label="Queues and limits">
          <SectionLabel>Queues &amp; limits</SectionLabel>
          <Setting
            name="Dispute SLA"
            desc="Days of seller silence before a dispute is flagged and the sweep escalates it."
          >
            <span className="kv">
              <b>{DISPUTE_SLA_DAYS} days</b>
            </span>
          </Setting>
          <Setting name="Table pages" desc="Rows per page across the console's queues.">
            <span className="kv">
              <b>{ORDERS_PAGE_SIZE}</b>
            </span>
          </Setting>
          <Setting name="Audit pages" desc="Entries per page in the append-only log.">
            <span className="kv">
              <b>{AUDIT_PAGE_SIZE}</b>
            </span>
          </Setting>
          <RowMeta className="mt-3">
            Compiled into the build (src/lib/admin/queries.ts) — changing them is a code review,
            on purpose.
          </RowMeta>
        </Block>

        <Block as="section" aria-label="Access">
          <SectionLabel>Access ({roster.length})</SectionLabel>
          <div className="rowlist">
            {roster.map((m) => {
              const stub = !m.displayName && !m.username;
              return (
                <div key={m.userId} className="jobrow">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <RowTitle as="span" className={cx("!text-body", stub && "person--stub")}>
                      {m.displayName ?? (m.username ? `@${m.username}` : `User ${m.userId.slice(0, 8)}`)}
                    </RowTitle>
                    {m.role === "viewer" ? (
                      <Badge tone="warn">read-only</Badge>
                    ) : (
                      <span className="status-plain">admin</span>
                    )}
                  </div>
                  <RowMeta className="mt-0.5">
                    since {new Date(m.addedAt).toLocaleDateString()}
                    {m.note && ` · “${m.note}”`}
                  </RowMeta>
                </div>
              );
            })}
          </div>
          <RowMeta className="mt-3">
            Membership and roles are managed in SQL (admin_users, 0018/0023) — there is no grant
            button here, by design. Every mutation re-checks this table server-side.
          </RowMeta>
        </Block>
      </div>
    </>
  );
}
