import { notFound } from "next/navigation";

import { Block, Deck, ObjectRow, PageHead, PageSub, RowList, RowMeta, Statement, TextLink, TileHead } from "@/components/ui";
import { dayTimeSaid } from "@/lib/format";
import { writeAudit } from "@/lib/admin/audit";
import { adminReadClient, requireAdminRead } from "@/lib/admin/guard";

import { AgentChatGate } from "../../agent-admin-forms";
import { approvalTitle, eventLine, limitsLine } from "./view";

export const dynamic = "force-dynamic";

const when = (iso: string | null) => (iso ? dayTimeSaid(iso) : "—");

/** A stored state as words ("kept_separate" → "Kept separate"). */
const said = (word: string | null) => {
  const text = (word ?? "").replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * One member's agent, for support and disputes (plan: "admin controls" 3):
 * their limits with versions, tasks, the record of what the agent did, and
 * its approvals — read-only. Their chat isn't loaded here; it opens only
 * through the audited gate below, for an abuse report or a dispute.
 *
 * The numbers on their limits are a seller's floor and a buyer's ceiling
 * (agent-data-rules.md §1: admin surfaces show ids, states and counts). Only
 * a full admin sees them, and each view writes one audit row first; a viewer
 * sees the states and versions without the amounts, including the amounts
 * derived from them (counters and approvals). See view.ts.
 */
export default async function AdminAgentMember({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireAdminRead();
  const admin = await adminReadClient();
  const { data: profile, error: profileError } = await admin.from("profiles").select("id, username, display_name").eq("id", id).maybeSingle();
  // A failed read is an error page, not "no such member" (N138).
  if (profileError) throw new Error("Couldn't load this member. Try again.");
  if (!profile) notFound();
  let showLimits = context.role === "admin";
  if (showLimits) {
    try {
      await writeAudit(admin, { actorId: context.userId, action: "agent.limits_viewed", subjectType: "user", subjectId: id, reason: "support view of agent limits" });
    } catch {
      // Unrecorded means unseen.
      showLimits = false;
    }
  }

  const [mandates, tasks, events, approvals] = await Promise.all([
    admin.from("agent_mandates").select("id, scope, listing_id, status, version, minimum_cents, target_cents, ceiling_cents, ceiling_basis, style, created_at, ended_at").eq("owner_id", id).order("created_at", { ascending: false }).limit(50),
    admin.from("agent_tasks").select("id, scope, objective, status, outcome, offer_id, listing_id, updated_at").eq("owner_id", id).order("updated_at", { ascending: false }).limit(50),
    admin.from("agent_events").select("id, task_id, kind, initiated_by, inputs, result, mandate_version, created_at").eq("owner_id", id).order("created_at", { ascending: false }).limit(60),
    admin.from("agent_approvals").select("id, offer_id, round_no, amount_cents, reason, status, created_at, decided_at").eq("owner_id", id).order("created_at", { ascending: false }).limit(30),
  ]);
  const listingIds = [...new Set((mandates.data ?? []).map((m) => m.listing_id))];
  const { data: listings } = listingIds.length
    ? await admin.from("listings").select("id, title").in("id", listingIds)
    : { data: [] as { id: string; title: string }[] };
  const titleOf = new Map((listings ?? []).map((l) => [l.id, l.title]));

  return (
    <>
      <PageHead eyebrow={<TextLink href="/admin/agent">Agent</TextLink>}>
        <Statement size="s">
          <strong>{profile.display_name ?? `@${profile.username ?? "member"}`}&apos;s agent,</strong> read-only.
        </Statement>
        <PageSub keep>
          Pause it from the agent page&apos;s targeted switches (one member&apos;s agent).
          {showLimits ? " Viewing their amounts is recorded in the audit log." : ""}
        </PageSub>
      </PageHead>

      <Block as="section" aria-label="Limits" className="mb-8">
        <TileHead label="Limits (mandates)" />
        <RowList>
          {(mandates.data ?? []).map((m) => (
            <ObjectRow
              key={m.id}
              href={`/listings/${m.listing_id}`}
              title={`${m.scope === "seller" ? "Selling" : "Buying"} · ${titleOf.get(m.listing_id) ?? m.listing_id}`}
              meta={`${said(m.status)} · version ${m.version} · ${limitsLine(m, showLimits)} · since ${when(m.created_at)}${m.ended_at ? ` · ended ${when(m.ended_at)}` : ""}`}
            />
          ))}
          {mandates.error ? (
            <RowMeta role="alert">Couldn&apos;t read their limits. Reload to try again.</RowMeta>
          ) : (
            !mandates.data?.length && <RowMeta>No agent limits set.</RowMeta>
          )}
        </RowList>
      </Block>

      <Deck layout="split" className="mb-8">
        <Block as="section" aria-label="Tasks">
          <TileHead label="Tasks" />
          <RowList>
            {(tasks.data ?? []).map((t) => (
              <ObjectRow key={t.id} title={t.objective} meta={`${said(t.scope)} · ${said(t.status)}${t.outcome ? ` · ${said(t.outcome)}` : ""} · ${when(t.updated_at)}`} />
            ))}
            {tasks.error ? (
            <RowMeta role="alert">Couldn&apos;t read their tasks. Reload to try again.</RowMeta>
          ) : (
            !tasks.data?.length && <RowMeta>No tasks.</RowMeta>
          )}
          </RowList>
        </Block>
        <Block as="section" aria-label="Approvals">
          <TileHead label="Approvals" />
          <RowList>
            {(approvals.data ?? []).map((a) => (
              <ObjectRow key={a.id} title={approvalTitle(a, showLimits)} meta={`${said(a.status)} · asked ${when(a.created_at)}${a.decided_at ? ` · answered ${when(a.decided_at)}` : ""}`} />
            ))}
            {approvals.error ? (
            <RowMeta role="alert">Couldn&apos;t read their approvals. Reload to try again.</RowMeta>
          ) : (
            !approvals.data?.length && <RowMeta>None asked.</RowMeta>
          )}
          </RowList>
        </Block>
      </Deck>

      <Block as="section" aria-label="Record" className="mb-8">
        <TileHead label="What the agent did" end={<RowMeta as="span">newest first</RowMeta>} />
        <RowList>
          {(events.data ?? []).map((e) => (
            <ObjectRow key={e.id} title={eventLine(e, showLimits)} meta={`${e.initiated_by ?? ""}${e.mandate_version != null ? ` · mandate v${e.mandate_version}` : ""} · ${when(e.created_at)}`} />
          ))}
          {events.error ? (
            <RowMeta role="alert">Couldn&apos;t read what the agent did. Reload to try again.</RowMeta>
          ) : (
            !events.data?.length && <RowMeta>Nothing recorded.</RowMeta>
          )}
        </RowList>
      </Block>

      <Block as="section" aria-label="Chat">
        <TileHead label="Agent chat" />
        <RowMeta className="mb-3">
          Closed by default (agent-data-rules.md). Open it only for an abuse report or a dispute this member is part of. The opening is audited
          before a line is shown.
        </RowMeta>
        <AgentChatGate member={profile.id} />
      </Block>
    </>
  );
}
