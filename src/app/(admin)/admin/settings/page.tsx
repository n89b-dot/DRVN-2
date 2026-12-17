import { cookies } from "next/headers";

import {
  AUDIT_PAGE_SIZE,
  DISPUTE_SLA_DAYS,
  ORDERS_PAGE_SIZE,
  getAdminRoster,
  getWorkerJobs,
  type WorkerJobRow,
} from "@/lib/admin/queries";
import { COPYRIGHT_PAGE_SIZE } from "@/lib/admin/copyright";
import { IDENTITY_REVIEWS_PAGE_SIZE } from "@/lib/admin/product-identity";
import { resolvePaymentsMode, type PaymentsMode } from "@/lib/env";
import { dateSaid } from "@/lib/format";

import { TestAlertButton } from "./settings-controls";
import { ALERT_TRIGGERS, JOB_LABEL } from "./settings-words";
import { StatusChip, type StatusTone } from "@/components/commerce";
import { Note, PageHead, PageSub, SettingGroup, SettingRow, Statement, ThemeSetting } from "@/components/ui";

export const dynamic = "force-dynamic";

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
  // The state's colour is on the dot only; the word is in ink.
  const [tone, word]: [StatusTone, string] = job.disabled
    ? ["quiet", "Off"]
    : job.stale
      ? ["danger", job.lastSuccess ? "Overdue" : "Never ran"]
      : failedLast
        ? ["warn", "Retrying"]
        : ["ok", "Running"];
  return (
    <SettingRow
      title={JOB_LABEL[job.family] ?? job.family}
      value={desc}
      control={<StatusChip tone={tone}>{word}</StatusChip>}
    />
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

  const [payTone, payWord]: [StatusTone, string] = paymentsModeError
    ? ["danger", "Can't tell"]
    : paymentsMode === "stripe"
      ? stripeTestKey
        ? ["warn", "Stripe test"]
        : ["ok", "Live"]
      : ["warn", "Stub"];
  const [jobsTone, jobsWord]: [StatusTone, string] = !cronSecretConfigured
    ? ["danger", "Stopped"]
    : jobs === null
      ? ["quiet", "Can't read"]
      : overdueJobs
        ? ["danger", `${overdueJobs} overdue`]
        : ["ok", "On schedule"];
  const smallerPages = Math.min(IDENTITY_REVIEWS_PAGE_SIZE, COPYRIGHT_PAGE_SIZE);

  return (
    <>
      <PageHead reveal eyebrow="Settings">
        <Statement size="s">
          <strong>What the console can change</strong> from here.
        </Statement>
        <PageSub keep>
          And where everything else is really managed: operational dials live in code, env and SQL, not behind a form.
        </PageSub>
      </PageHead>

      <div className="grid max-w-[880px] gap-8">
        <SettingGroup label="Appearance">
          <SettingRow
            title="Theme"
            value="This browser only — stored as a cookie, shared with the product app."
            control={<ThemeSetting initialNight={night} />}
          />
        </SettingGroup>

        <SettingGroup label="Alerts">
          <SettingRow
            title="Webhook"
            value={
              webhookHost
                ? `Delivering to ${webhookHost} — Slack-compatible JSON.`
                : "Not configured. Set ADMIN_ALERT_WEBHOOK_URL in the deploy environment; until then alerts are recorded in the outbox but sent nowhere."
            }
            control={<StatusChip tone={webhookHost ? "ok" : "warn"}>{webhookHost ? "Configured" : "Off"}</StatusChip>}
          />
          <SettingRow title="Triggers" value={ALERT_TRIGGERS.join(" · ")} />
          <SettingRow
            title="Delivery check"
            value="Posts a harmless test message down the webhook."
            control={<TestAlertButton configured={Boolean(webhookHost)} />}
          />
        </SettingGroup>

        <SettingGroup label="Background jobs">
          <SettingRow
            title="Schedule"
            value={
              !cronSecretConfigured
                ? "CRON_SECRET is unset, so the scheduler can't run any job. Set it in the deploy environment."
                : jobs === null
                  ? "Couldn't read job history. Reload to try again."
                  : overdueJobs
                    ? `${overdueJobs === 1 ? "One job is" : `${overdueJobs} jobs are`} overdue — holds, payouts or alerts may be stuck. On a local dev server, run scripts/dev-jobs.sh (see its header).`
                    : "Every job has run on schedule."
            }
            control={<StatusChip tone={jobsTone}>{jobsWord}</StatusChip>}
          />
          {jobs?.map((job) => <JobRow key={job.family} job={job} />)}
        </SettingGroup>

        <div className="grid gap-2">
          <SettingGroup label="Operations">
            <SettingRow
              title="Payments mode"
              value={
                paymentsModeError
                  ? "Could not resolve — misconfigured. Fix in the deploy environment; see the exact rule in src/lib/env.ts (resolvePaymentsMode)."
                  : paymentsMode === "stripe"
                    ? stripeTestKey
                      ? "Stripe in test mode — test cards only, no real money moves."
                      : "Live Stripe integration — real charges, real transfers."
                    : "Stub provider — no real money moves. Fine for dev, refused in production without an explicit override."
              }
              control={<StatusChip tone={payTone}>{payWord}</StatusChip>}
            />
            <SettingRow
              title="Monitoring (Sentry)"
              value={
                monitoringConfigured
                  ? "SENTRY_DSN is set — errors and captured messages ship there."
                  : "SENTRY_DSN is unset — errors log to the platform's own logs only. Required for live-money production (validatePaymentsEnv)."
              }
              control={
                <StatusChip tone={monitoringConfigured ? "ok" : "warn"}>{monitoringConfigured ? "Configured" : "Not set"}</StatusChip>
              }
            />
          </SettingGroup>
          <Note>Read-only: what is set and the resolved mode, never the value of a secret.</Note>
        </div>

        <div className="grid gap-2">
          <SettingGroup label="Queues & limits">
            <SettingRow
              title="Dispute SLA"
              value="Days of seller silence before a dispute is flagged and the sweep escalates it."
              control={<b>{DISPUTE_SLA_DAYS} days</b>}
            />
            <SettingRow
              title="Table pages"
              value={`Rows per page across the console's queues; product reviews and copyright show ${smallerPages}.`}
              control={<b>{ORDERS_PAGE_SIZE}</b>}
            />
            <SettingRow title="Audit pages" value="Entries per page in the append-only log." control={<b>{AUDIT_PAGE_SIZE}</b>} />
          </SettingGroup>
          <Note>Compiled into the build (src/lib/admin/queries.ts) — changing them is a code review, on purpose.</Note>
        </div>

        <div className="grid gap-2">
          <SettingGroup label={`Access (${roster.length})`}>
            {roster.map((m) => (
              <SettingRow
                key={m.userId}
                title={m.displayName ?? (m.username ? `@${m.username}` : `User ${m.userId.slice(0, 8)}`)}
                value={`Since ${dateSaid(m.addedAt)}${m.note ? ` · “${m.note}”` : ""}`}
                control={m.role === "viewer" ? "View only" : "Admin"}
              />
            ))}
          </SettingGroup>
          <Note>
            Membership and roles are managed in SQL (admin_users, 0018/0023) — there is no grant button here, by design. Every
            change re-checks this table on the server.
          </Note>
        </div>
      </div>
    </>
  );
}
