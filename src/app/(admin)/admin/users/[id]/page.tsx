import Link from "next/link";
import { notFound } from "next/navigation";

import { StatusChip, type StatusTone } from "@/components/commerce";
import {
  Block,
  DataTable,
  Deck,
  KeyValueTable,
  PageHead,
  RowMeta,
  SettingRow,
  Statement,
  TextLink,
  TileHead,
} from "@/components/ui";
import { adminAddNote, adminSuspendUser, adminUnsuspendUser } from "@/lib/admin/actions";
import { getUserDetail, type AdminUserOrderRow } from "@/lib/admin/queries";
import { isDeletionPending } from "@/lib/admin/presentation";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { dateSaid, dayTimeSaid, personLabel, plural } from "@/lib/format";

import { ActionDialog } from "../../_components/action-dialog";

export const dynamic = "force-dynamic";

/** A listing's state as an ink word after its dot, as on Listings. */
const LISTING_STATE: Record<string, [StatusTone, string]> = {
  active: ["ok", "Active"],
  reserved: ["warn", "Reserved"],
  removed: ["danger", "Removed"],
};

function OrderTable({
  caption,
  rows,
  role,
  empty,
}: {
  caption: string;
  rows: AdminUserOrderRow[];
  role: "buyer" | "seller";
  empty: string;
}) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(o) => o.id}
      empty={
        <Block as="section" aria-label={caption}>
          <TileHead label={caption} />
          <RowMeta className="mt-2">{empty}</RowMeta>
        </Block>
      }
      columns={[
        {
          key: "part",
          head: "Part",
          cell: (o) => (
            <Link href={`/admin/orders/${o.id}`} className="font-semibold hover:text-live">
              {o.title}
            </Link>
          ),
        },
        {
          key: "state",
          head: "State",
          cell: (o) => <StatusChip status={o.disputed ? "disputed" : o.status} />,
        },
        {
          key: "who",
          head: role === "buyer" ? "From" : "To",
          dim: true,
          cell: (o) => personLabel(o.counterparty),
        },
        { key: "when", head: "Placed", dim: true, cell: (o) => dateSaid(o.createdAt) },
        {
          key: "total",
          head: "Total",
          numeric: true,
          cell: (o) => (
            <>
              {formatPrice(o.totalCents)}
              {o.refundedCents > 0 ? <RowMeta as="span"> · refunded {formatPrice(o.refundedCents)}</RowMeta> : null}
            </>
          ),
        },
      ]}
    />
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

  const deleting = Boolean(user.suspendedAt && isDeletionPending(user.suspendedReason));
  const [stateTone, stateWord]: [StatusTone, string] = deleting
    ? ["warn", "Deletion in progress"]
    : user.suspendedAt
      ? ["danger", "Suspended"]
      : ["ok", "Active"];

  return (
    <>
      <nav aria-label="Breadcrumb" className="mt-2">
        <TextLink href="/admin/users">← Users</TextLink>
      </nav>

      <PageHead
        reveal
        eyebrow={`@${user.username ?? "—"} · joined ${dateSaid(user.createdAt)}${user.isAdmin ? " · console admin" : ""}`}
      >
        {/* The state is the first word, in ink; the person follows in grey. */}
        <Statement size="s">
          <strong>{stateWord}:</strong> {personLabel(user)}
        </Statement>
      </PageHead>

      <Deck layout="split" className="mb-8">
        <div className="grid grid-cols-1 content-start gap-6">
          <Block as="section" aria-label="What support can do">
            <TileHead label="What support can do" />
            <div className="mt-2 grid">
              {user.isAdmin ? (
                <SettingRow title="Suspend" value="Admins are managed in SQL, not from the console." />
              ) : deleting ? (
                <SettingRow
                  title="Account deletion"
                  value="The member asked to delete their account. Their profile stays hidden while the deletion job runs."
                />
              ) : user.suspendedAt ? (
                <SettingRow
                  title="Lift suspension"
                  value="Clears the suspension and reactivates the listings it paused."
                  control={
                    <ActionDialog
                      action={adminUnsuspendUser}
                      title={`Lift suspension — ${personLabel(user)}`}
                      trigger="Unsuspend"
                      hidden={{ user_id: user.id }}
                      confirmNote="Clears the suspension and reactivates the listings it paused."
                      fields={[{ kind: "reason" }]}
                      submitLabel="Lift suspension"
                    />
                  }
                />
              ) : (
                <SettingRow
                  title="Suspend"
                  value="Pauses their live listings and blocks new ones. Existing orders are unaffected."
                  control={
                    <ActionDialog
                      action={adminSuspendUser}
                      title={`Suspend ${personLabel(user)}`}
                      trigger="Suspend"
                      hidden={{ user_id: user.id }}
                      confirmNote="Pauses their live listings, hides their stock from browse, and blocks new listings. They can't message, ask questions or make offers while it lasts. Existing orders are unaffected — resolve those individually."
                      fields={[{ kind: "reason", label: "Reason — the member is told this" }]}
                      submitLabel="Suspend user"
                    />
                  }
                />
              )}
              {user.username ? (
                <SettingRow title="Public profile" value="What other members see." control={<TextLink href={`/u/${user.username}`}>Open →</TextLink>} />
              ) : null}
            </div>
          </Block>

          <OrderTable
            caption={`Sales: ${user.totals.sales}${user.totals.sales > user.sales.length ? `, latest ${user.sales.length}` : ""}`}
            rows={user.sales}
            role="seller"
            empty="Nothing sold."
          />
          <OrderTable
            caption={`Purchases: ${user.totals.purchases}${user.totals.purchases > user.purchases.length ? `, latest ${user.purchases.length}` : ""}`}
            rows={user.purchases}
            role="buyer"
            empty="Nothing bought."
          />

          <DataTable
            caption={`Listings: ${user.totals.listings}${user.totals.listings > user.listings.length ? `, latest ${user.listings.length}` : ""}`}
            rows={user.listings}
            rowKey={(l) => l.id}
            empty={
              <Block as="section" aria-label="Listings">
                <TileHead label="Listings" />
                <RowMeta className="mt-2">No listings.</RowMeta>
              </Block>
            }
            columns={[
              {
                key: "part",
                head: "Part",
                cell: (l) => (
                  <>
                    <Link href={`/listings/${l.id}`} className="font-semibold hover:text-live">
                      {l.title}
                    </Link>
                    {l.status === "removed" && l.removed_reason ? <RowMeta>“{l.removed_reason}”</RowMeta> : null}
                  </>
                ),
              },
              {
                key: "state",
                head: "State",
                cell: (l) => {
                  const [tone, word] = LISTING_STATE[l.status] ?? ["quiet", l.status.charAt(0).toUpperCase() + l.status.slice(1)];
                  return <StatusChip tone={tone}>{word}</StatusChip>;
                },
              },
              { key: "price", head: "Price", numeric: true, cell: (l) => formatPrice(l.price_cents) },
            ]}
          />

          {user.reportsAgainst.length > 0 && (
            <Block as="section" aria-label="Reports against this user">
              <TileHead label="Reports against this user" />
              <KeyValueTable
                rows={user.reportsAgainst.map((r) => ({
                  label: dateSaid(r.created_at),
                  value: (
                    <>
                      <b>{r.reason.charAt(0).toUpperCase() + r.reason.slice(1).replaceAll("_", " ")}</b> · by {personLabel(r.reporter)} · {r.status}
                      {r.detail ? <> — “{r.detail}”</> : null}
                    </>
                  ),
                }))}
              />
            </Block>
          )}

          <Block as="section" aria-label="Admin history">
            <TileHead
              label="Admin actions on this user"
              end={
                <ActionDialog
                  action={adminAddNote}
                  cannotUndo
                  title="Internal note"
                  trigger="Add note"
                  hidden={{ subject_type: "user", subject_id: user.id }}
                  confirmNote="Internal only — lands in the history below and the audit log, visible to admins alone."
                  fields={[{ kind: "reason", label: "Note", placeholder: "What the next admin needs to know" }]}
                  submitLabel="Record note"
                />
              }
            />
            {user.adminHistory.length ? (
              <KeyValueTable
                rows={user.adminHistory.map((a) => ({
                  label: dayTimeSaid(a.created_at),
                  value: (
                    <>
                      <b>{a.action}</b> — “{a.reason}”
                    </>
                  ),
                }))}
              />
            ) : (
              <RowMeta className="mt-2">None. Anything done here is recorded permanently.</RowMeta>
            )}
          </Block>
        </div>

        {/* Beside it on a computer, under it on a phone: who they are. */}
        <div className="grid grid-cols-1 content-start gap-6">
          <Block as="section" aria-label="Account">
            <TileHead label="Account" />
            <KeyValueTable
              rows={[
                { label: "State", value: <StatusChip tone={stateTone}>{stateWord}</StatusChip> },
                ...(user.suspendedAt && user.suspendedReason && !deleting
                  ? [{ label: "Why", value: `${dateSaid(user.suspendedAt)} — “${user.suspendedReason}”` }]
                  : []),
                { label: "User id", value: user.id },
                { label: "Type", value: user.profileType },
                {
                  label: "Payouts",
                  value: user.payoutsEnabled ? "enabled" : user.stripeAccountId ? "onboarding incomplete" : "not set up",
                },
                { label: "Stripe account", value: user.stripeAccountId ?? "—" },
              ]}
            />
          </Block>
          <Block as="section" aria-label="Their history">
            <TileHead label="Their history" />
            <KeyValueTable
              rows={[
                { label: "Purchases", value: plural(user.totals.purchases, "purchase") },
                { label: "Sales", value: plural(user.totals.sales, "sale") },
                {
                  label: "Disputes",
                  value: `${plural(user.totals.disputes, "dispute")}${user.totals.disputesLost > 0 ? `, ${user.totals.disputesLost} lost as seller` : ""}`,
                },
                { label: "Reports against", value: String(user.totals.reportsAgainst) },
              ]}
            />
          </Block>
        </div>
      </Deck>
    </>
  );
}
