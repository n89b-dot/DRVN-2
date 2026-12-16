import { notFound } from "next/navigation";

import { Rv } from "@/components/livesheet";
import {
  Badge,
  Block,
  KeyValueTable,
  RowMeta,
  RowTitle,
  SectionLabel,
  TextLink,
} from "@/components/ui";
import { adminAddNote, adminSuspendUser, adminUnsuspendUser } from "@/lib/admin/actions";
import { getUserDetail, type AdminUserOrderRow } from "@/lib/admin/queries";
import { isDeletionPending, ORDER_STATUS_TONE } from "@/lib/admin/presentation";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { cx, isPersonStub, personLabel, plural } from "@/lib/format";

import { ActionDialog } from "../../_components/action-dialog";

export const dynamic = "force-dynamic";

function OrderList({
  rows,
  role,
  empty,
}: {
  rows: AdminUserOrderRow[];
  role: "buyer" | "seller";
  empty: string;
}) {
  if (!rows.length) return <RowMeta className="mt-2">{empty}</RowMeta>;
  return (
    <div className="rowlist">
      {rows.map((o) => (
        <div key={o.id} className="jobrow">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <RowTitle href={`/admin/orders/${o.id}`}>
              {o.title}
            </RowTitle>
            <span className="flex items-baseline gap-2">
              {o.disputed && <Badge tone="live">disputed</Badge>}
              <Badge tone={ORDER_STATUS_TONE[o.status] ?? "spent"}>
                {o.status.replace("_", " ")}
              </Badge>
              <span className="kv">{formatPrice(o.totalCents)}</span>
            </span>
          </div>
          <RowMeta className="mt-0.5">
            {new Date(o.createdAt).toLocaleDateString()} ·{" "}
            {role === "buyer" ? "from" : "to"}{" "}
            <span className={cx(isPersonStub(o.counterparty) && "person--stub")}>
              {personLabel(o.counterparty)}
            </span>
            {o.refundedCents > 0 && ` · refunded ${formatPrice(o.refundedCents)}`}
          </RowMeta>
        </div>
      ))}
    </div>
  );
}

/**
 * One person, whole story: identity and payout state, both sides of their
 * order history, their stock, the reports naming them, and every admin action
 * that ever touched them — the sheet a suspend or refund decision reads first.
 */
export default async function AdminUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getUserDetail(id);
  if (!user) notFound();

  return (
    <>
      <nav aria-label="Breadcrumb" className="mt-2">
        <TextLink href="/admin/users">
          ← Users
        </TextLink>
      </nav>

      <Rv as="header" className="pagehead">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className={cx(isPersonStub(user) && "person--stub")}>{personLabel(user)}</h1>
          {user.suspendedAt && isDeletionPending(user.suspendedReason) ? (
            <Badge tone="warn">deletion in progress</Badge>
          ) : user.suspendedAt ? (
            <Badge tone="live">suspended</Badge>
          ) : (
            <Badge tone="ok">active</Badge>
          )}
          {user.isAdmin && <Badge tone="emphasis">console admin</Badge>}
        </div>
        <p className="pagehead__sub">
          @{user.username ?? "—"} · joined {new Date(user.createdAt).toLocaleDateString()} ·{" "}
          {plural(user.totals.purchases, "purchase")} · {plural(user.totals.sales, "sale")} ·{" "}
          {plural(user.totals.disputes, "dispute")}
          {user.totals.disputesLost > 0 && (
            <>
              {" "}
              ·{" "}
              <span className="text-live">
                {user.totals.disputesLost} lost as seller
              </span>
            </>
          )}
        </p>
      </Rv>

      <div className="deck deck--two mb-8">
        <Block as="section" aria-label="Account">
          <SectionLabel>Account</SectionLabel>
          <KeyValueTable
            rows={[
              { label: "User id", value: user.id },
              { label: "Type", value: user.profileType },
              {
                label: "Payouts",
                value: user.payoutsEnabled
                  ? "enabled"
                  : user.stripeAccountId
                    ? "onboarding incomplete"
                    : "not set up",
              },
              { label: "Stripe account", value: user.stripeAccountId ?? "—" },
              {
                label: "Reports against",
                value: String(user.totals.reportsAgainst),
              },
            ]}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            {user.username && (
              <TextLink href={`/u/${user.username}`}>
                Public profile →
              </TextLink>
            )}
            {user.isAdmin ? (
              <Badge tone="spent">Admins are managed in SQL</Badge>
            ) : user.suspendedAt && isDeletionPending(user.suspendedReason) ? (
              <RowMeta as="span">
                The member asked to delete their account. Their profile stays hidden while the
                deletion job runs.
              </RowMeta>
            ) : user.suspendedAt ? (
              <ActionDialog
                action={adminUnsuspendUser}
                title={`Lift suspension — ${personLabel(user)}`}
                trigger="Unsuspend"
                triggerClassName="btn"
                hidden={{ user_id: user.id }}
                confirmNote="Clears the suspension and reactivates the listings it paused."
                fields={[{ kind: "reason" }]}
                submitLabel="Lift suspension"
              />
            ) : (
              <ActionDialog
                action={adminSuspendUser}
                title={`Suspend ${personLabel(user)}`}
                trigger="Suspend"
                triggerClassName="btn btn--live"
                danger
                hidden={{ user_id: user.id }}
                confirmNote="Pauses their live listings, hides their stock from browse, and blocks new listings. Existing orders are unaffected — resolve those individually."
                fields={[{ kind: "reason" }]}
                submitLabel="Suspend user"
              />
            )}
          </div>
          {user.suspendedAt && user.suspendedReason && (
            <RowMeta tone="attention" className="mt-3">
              Suspended {new Date(user.suspendedAt).toLocaleDateString()} — “{user.suspendedReason}”
            </RowMeta>
          )}
        </Block>

        <Block as="section" aria-label="Listings">
          <SectionLabel>
            Listings ({user.totals.listings}
            {user.totals.listings > user.listings.length ? `, latest ${user.listings.length}` : ""})
          </SectionLabel>
          {user.listings.length ? (
            <div className="rowlist">
              {user.listings.map((l) => (
                <div key={l.id} className="jobrow">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <RowTitle href={`/listings/${l.id}`}>
                      {l.title}
                    </RowTitle>
                    <span className="flex items-baseline gap-2">
                      <Badge
                        tone={
                          l.status === "removed"
                            ? "live"
                            : l.status === "active"
                              ? "ok"
                              : "spent"
                        }
                      >
                        {l.status}
                      </Badge>
                      <span className="kv">{formatPrice(l.price_cents)}</span>
                    </span>
                  </div>
                  {l.status === "removed" && l.removed_reason && (
                    <RowMeta tone="attention" className="mt-0.5">“{l.removed_reason}”</RowMeta>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <RowMeta className="mt-2">No listings.</RowMeta>
          )}
        </Block>
      </div>

      <div className="deck deck--two mb-8">
        <Block as="section" aria-label="Sales">
          <SectionLabel>
            Sales ({user.totals.sales}
            {user.totals.sales > user.sales.length ? `, latest ${user.sales.length}` : ""})
          </SectionLabel>
          <OrderList rows={user.sales} role="seller" empty="Nothing sold." />
        </Block>
        <Block as="section" aria-label="Purchases">
          <SectionLabel>
            Purchases ({user.totals.purchases}
            {user.totals.purchases > user.purchases.length
              ? `, latest ${user.purchases.length}`
              : ""})
          </SectionLabel>
          <OrderList rows={user.purchases} role="buyer" empty="Nothing bought." />
        </Block>
      </div>

      {user.reportsAgainst.length > 0 && (
        <section aria-label="Reports against this user" className="mb-8">
          <SectionLabel>Reports against this user</SectionLabel>
          <div className="rowlist">
            {user.reportsAgainst.map((r) => (
              <div key={r.id} className="jobrow">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Badge tone="live">{r.reason.replaceAll("_", " ")}</Badge>
                  <RowMeta as="span">
                    by{" "}
                    <span className={cx(isPersonStub(r.reporter) && "person--stub")}>
                      {personLabel(r.reporter)}
                    </span>{" "}
                    · {new Date(r.created_at).toLocaleDateString()} ·{" "}
                    {r.status}
                  </RowMeta>
                </div>
                {r.detail && <p className="mt-1 text-body">“{r.detail}”</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Admin history">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <SectionLabel className="!mb-0">Admin actions on this user</SectionLabel>
          <ActionDialog
            action={adminAddNote}
            title="Internal note"
            trigger="Add note"
            triggerClassName="relbtn !static"
            hidden={{ subject_type: "user", subject_id: user.id }}
            confirmNote="Internal only — lands in the history below and the audit log, visible to admins alone."
            fields={[{ kind: "reason", label: "Note", placeholder: "What the next admin needs to know" }]}
            submitLabel="Record note"
          />
        </div>
        {user.adminHistory.length ? (
          <div className="rowlist">
            {user.adminHistory.map((a) => (
              <div key={a.id} className="jobrow">
                <RowMeta>
                  {a.action} · {new Date(a.created_at).toLocaleString()}
                </RowMeta>
                <p className="mt-0.5 text-body">“{a.reason}”</p>
              </div>
            ))}
          </div>
        ) : (
          <RowMeta className="mt-2">None. Anything done here is recorded permanently.</RowMeta>
        )}
      </section>
    </>
  );
}
