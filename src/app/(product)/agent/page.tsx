import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AgentHeader } from "@/components/commerce";
import {
  Alert,
  Block,
  ButtonLink,
  EmptyState,
  FieldHint,
  Foot,
  ObjectRow,
  PageFrame,
  Panel,
  RowList,
  SheetTabs,
  SplitView,
  Statement,
  TextLink,
  ThreadDivider,
  ThreadEvent,
  TileHead,
} from "@/components/ui";
import { ApprovalActions } from "@/features/agent/approval-actions";
import { buyerStops } from "@/features/agent/buyer-stops";
import { StopBuyerAgent } from "@/features/agent/stop-buyer-agent";
import { StopNotices } from "@/features/agent/stop-notice";
import { agentStepOpen, agentTabOpen } from "@/lib/agent/beta";
import { AGENT_ACCEPT_RULE } from "@/lib/agent/copy";
import { loadAgentMode } from "@/lib/agent/member-mode";
import { AGENT_MODE_LABEL, agentModeAllowsChat } from "@/lib/agent/mode";
import { AgentChat } from "@/features/agent/agent-chat";
import { loadChat, parseAbout, resolveAbout } from "@/features/agent/chat-load";
import { loadPriceNudges } from "@/features/agent/nudges";

import { capture } from "@/lib/analytics";
import { reportError } from "@/lib/monitoring";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { agentStatusLine } from "./status-line";

export const metadata = { title: "Agent - DRVN" };
/** A chat turn may run up to TURN_TIMEOUT_MS (run.ts); the action that serves it gets twice that. */
export const maxDuration = 180;

type Task = {
  id: string;
  scope: string;
  objective: string;
  status: string;
  mandate_id: string | null;
  listing_id: string | null;
  offer_id: string | null;
  outcome: string | null;
  updated_at: string;
  finished_at: string | null;
};

type AgentEvent = {
  id: string;
  task_id: string | null;
  kind: string;
  inputs: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  initiated_by: string | null;
  created_at: string;
};

/** Why the agent is asking, in the owner's words (negotiate.ts ApprovalReason). */
/** This request's clock, outside render so the component stays pure. */
function requestTime(): number {
  return Date.now();
}

function approvalLine(reason: string | null, amountCents: number | null): string {
  const amount = amountCents != null ? formatPrice(amountCents) : "This offer";
  switch (reason) {
    case "meets_target":
      return `Buyer's offer ${amount} reaches your target · your agent recommends accepting`;
    case "final_offer_clears_minimum":
      return `Buyer's final offer ${amount} · your agent recommends accepting`;
    // The buyer's side (A3b): the seller's counter is over the max.
    case "over_ceiling":
      return `Seller's counter ${amount} is over your max · accept it, or let your agent stop`;
    case "over_ceiling_no_offers_left":
      return `Out of rounds · the seller's counter is ${amount}, over your max`;
    default:
      return `${amount} · your agent needs your answer`;
  }
}

/** A held decision, said plainly (negotiate.ts HoldReason). */
const HOLD_LINE: Record<string, string> = {
  at_limit: "At your minimum",
  not_my_turn: "Waiting for the buyer",
  no_offers_left: "The buyer has no offers left",
  limits_conflict: "Your minimum is above the asking price",
  limits_missing: "Needs a minimum",
  listing_unavailable: "Listing isn't live",
  expired: "The offer expired",
  settled: "The offer is settled",
};

const STATUS_LINE: Record<string, string> = {
  working: "Working on it",
  waiting_for_event: "Waiting for the buyer",
  needs_approval: "Needs you",
  completed: "Done",
  failed: "Stopped",
  cancelled: "Stopped",
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/**
 * What your agent does, beside the page at 1024px and under it on a phone
 * (6.4e): the one black Panel. It is the first-visit introduction too, so
 * a first-time member isn't told the same thing twice.
 */
function WhatItDoes() {
  return (
    <Panel aria-labelledby="agent-does">
      <div className="grid gap-6">
        <Statement as="h2" size="s" id="agent-does">
          Your agent works for you, <strong>inside limits you set.</strong>
        </Statement>
        <dl className="grid gap-4 text-body">
          <div>
            <dt className="font-semibold">Selling</dt>
            <dd className="text-ink-2">Handles offers on your listings within your minimum and target. Turn it on from a listing.</dd>
          </div>
          <div>
            <dt className="font-semibold">Buying</dt>
            <dd className="text-ink-2">Negotiates a part for you up to your private max. Start it from a listing&rsquo;s Make an offer.</dd>
          </div>
          <div>
            <dt className="font-semibold">Garage</dt>
            <dd className="text-ink-2">Finds parts for your car and keeps its build up to date. Ask it here.</dd>
          </div>
        </dl>
      </div>
      <div className="grid gap-4 text-small text-ink-2">
        <p>
          {AGENT_ACCEPT_RULE} It never messages anyone else. Every task here also works without it.
        </p>
        <p>
          How much it does on its own is set in <TextLink tone="inline" href="/settings/agent">Settings</TextLink>.
        </p>
      </div>
    </Panel>
  );
}

/**
 * The Agent tab (A3a): what the member's agent is
 * doing, in three segments so money decisions are never buried — Needs you
 * (each row with its one action), Working, Done — and below them the quiet
 * record of what it did, each with a way to see why. Then the chat (A3c),
 * with what the agent does beside it (6.4e).
 */
export default async function AgentPage({ searchParams }: { searchParams: Promise<{ view?: string; about?: string }> }) {
  if (!(await agentTabOpen())) notFound();
  const user = await getViewer();
  if (!user) redirect("/login?next=/agent");
  const supabase = await getPageClient();
  const { view, about: aboutParam } = await searchParams;

  const [tasksRead, approvalsRead, mandatesRead, eventsRead] = await Promise.all([
    supabase
      .from("agent_tasks")
      .select("id, scope, objective, status, mandate_id, listing_id, offer_id, outcome, updated_at, finished_at")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("agent_approvals")
      .select("id, task_id, offer_id, round_no, amount_cents, reason, created_at")
      .eq("owner_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    supabase.from("agent_mandates").select("id, listing_id, status, scope").eq("owner_id", user.id).in("status", ["active", "paused"]),
    supabase
      .from("agent_events")
      .select("id, task_id, kind, inputs, result, initiated_by, created_at")
      .eq("owner_id", user.id)
      .in("kind", ["move", "decision"])
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  const { data: tasks } = tasksRead;
  const { data: approvals } = approvalsRead;
  const { data: mandates } = mandatesRead;
  const { data: events } = eventsRead;
  // A read that failed is never shown as nothing to do (round 9, finding
  // 18): what the agent is doing, and its record, each say so with Try again.
  const workUnread = Boolean(tasksRead.error || approvalsRead.error || mandatesRead.error);
  const recordUnread = Boolean(eventsRead.error);
  if (workUnread || recordUnread) {
    reportError("[agent] page read failed", {
      tasks: tasksRead.error,
      approvals: approvalsRead.error,
      mandates: mandatesRead.error,
      events: eventsRead.error,
    });
  }

  // AG-7: Off hides the chat and the suggestions; Suggest keeps both but no mandate starts.
  const mode = await loadAgentMode(user.id);
  // The chat (A3c), once its step is open (loadChat: the last 50, read as the member).
  const chatOpen = (await agentStepOpen("chat")) && agentModeAllowsChat(mode);
  // A5: price-drop suggestions, with the seller's agent step.
  const nudges = (await agentStepOpen("seller")) && agentModeAllowsChat(mode) ? await loadPriceNudges(supabase, user.id, requestTime()) : [];
  const chat = chatOpen ? await loadChat(supabase, user.id) : [];
  // Opened from a listing or car on a phone ("Ask your agent"): the chip.
  const about = chatOpen ? await resolveAbout(supabase, user.id, parseAbout(aboutParam)) : null;

  const allTasks = (tasks ?? []) as Task[];
  const pending = approvals ?? [];
  const taskById = new Map(allTasks.map((t) => [t.id, t]));
  const listingIds = [...new Set([...allTasks.map((t) => t.listing_id), ...(mandates ?? []).map((m) => m.listing_id)].filter((id): id is string => Boolean(id)))];
  const offerIds = [...new Set(allTasks.map((t) => t.offer_id).filter((id): id is string => Boolean(id)))];

  const [{ data: listings }, { data: images }, { data: offers }] = await Promise.all([
    listingIds.length
      ? supabase.from("listings").select("id, title, price_cents").in("id", listingIds)
      : Promise.resolve({ data: [] as { id: string; title: string; price_cents: number }[] }),
    listingIds.length
      ? supabase.from("listing_images").select("listing_id, url, position").in("listing_id", listingIds).order("position")
      : Promise.resolve({ data: [] as { listing_id: string; url: string; position: number }[] }),
    offerIds.length
      ? supabase.from("offers").select("id, status, round_count, amount_cents, counter_amount_cents").in("id", offerIds)
      : Promise.resolve({ data: [] as { id: string; status: string; round_count: number; amount_cents: number; counter_amount_cents: number | null }[] }),
  ]);
  const listingById = new Map((listings ?? []).map((l) => [l.id, l]));
  const cover = new Map<string, string>();
  for (const image of images ?? []) if (!cover.has(image.listing_id)) cover.set(image.listing_id, image.url);
  const offerById = new Map((offers ?? []).map((o) => [o.id, o]));

  const titleOf = (listingId: string | null) => (listingId && listingById.get(listingId)?.title) || "A listing";
  const mediaOf = (listingId: string | null) => ({ src: (listingId && cover.get(listingId)) || undefined, alt: titleOf(listingId) });

  // "Stop negotiating for me" on every live buyer mandate, exactly once:
  // its Working row, its Needs you row, or a row of its own (buyer-stops.ts).
  const stops = buyerStops(mandates ?? [], allTasks, pending);
  const needsTasks = new Set(pending.map((a) => a.task_id));
  const working = allTasks.filter((t) => !t.finished_at && !needsTasks.has(t.id));
  const done = allTasks.filter((t) => t.finished_at);
  const handling = new Set((mandates ?? []).filter((m) => m.status === "active" && m.scope === "seller").map((m) => m.listing_id)).size;
  const buying = (mandates ?? []).filter((m) => m.status === "active" && m.scope === "buyer").length;

  // Unread, the alert below says so; a count here would say none.
  const status = workUnread ? null : agentStatusLine({ handling, buying, needsYou: pending.length });

  const taskRow = (task: Task) => {
    const offer = task.offer_id ? offerById.get(task.offer_id) : undefined;
    const href = task.offer_id ? `/offers/${task.offer_id}` : task.listing_id ? `/listings/${task.listing_id}/edit` : "/agent";
    const meta = task.finished_at
      ? task.outcome ?? STATUS_LINE[task.status] ?? task.status
      : offer
        ? `Round ${offer.round_count} · ${task.scope === "buyer" && task.status === "waiting_for_event" ? "Waiting for the seller" : STATUS_LINE[task.status] ?? task.status}`
        : task.scope === "buyer"
          ? "Opening an offer"
          : "Waiting for offers";
    const buyerMandate = stops.onTask.get(task.id);
    return (
      <ObjectRow
        key={task.id}
        as="li"
        href={buyerMandate ? undefined : href}
        mediaHref={buyerMandate ? href : undefined}
        media={mediaOf(task.listing_id)}
        title={titleOf(task.listing_id)}
        meta={meta}
        state={task.finished_at ? "done" : undefined}
        actions={buyerMandate ? <StopBuyerAgent mandateId={buyerMandate} offerId={task.offer_id} compact /> : undefined}
      />
    );
  };

  // The quiet record, newest day first, oldest-first within a day.
  const feed = (events ?? []) as AgentEvent[];
  const byDay = new Map<string, AgentEvent[]>();
  for (const event of [...feed].reverse()) {
    const key = day(event.created_at);
    byDay.set(key, [...(byDay.get(key) ?? []), event]);
  }
  const eventLine = (event: AgentEvent) => {
    const task = event.task_id ? taskById.get(event.task_id) : undefined;
    const title = titleOf(task?.listing_id ?? null);
    const why = task?.offer_id ? (
      <>
        {" · "}
        <TextLink tone="inline" href={`/offers/${task.offer_id}`} className="decoration-dotted">
          why
        </TextLink>
      </>
    ) : null;
    if (event.kind === "move") {
      const kind = String(event.inputs?.kind ?? "");
      const amount = typeof event.inputs?.amount_cents === "number" ? formatPrice(event.inputs.amount_cents) : "";
      const verb = kind === "counter" ? `Countered ${amount}` : kind === "decline" ? "Declined" : kind === "accept" ? "Accepted" : "Moved";
      return (
        <>
          {verb} on {title}
          {why}
        </>
      );
    }
    const decision = String(event.result?.reason ?? event.result?.decision ?? "");
    return (
      <>
        {HOLD_LINE[decision] ?? "Held"} on {title}
        {why}
      </>
    );
  };

  const needsPanel = (
    <Block>
    <RowList as="ul">
      {pending.map((approval) => {
        const task = taskById.get(approval.task_id);
        return (
          <ObjectRow
            key={approval.id}
            as="li"
            media={mediaOf(task?.listing_id ?? null)}
            mediaHref={approval.offer_id ? `/offers/${approval.offer_id}` : undefined}
            title={titleOf(task?.listing_id ?? null)}
            meta={approvalLine(approval.reason, approval.amount_cents)}
            below={
              <>
                <ApprovalActions approvalId={approval.id} offerId={approval.offer_id} amountCents={approval.amount_cents} />
                {stops.onApproval.has(approval.id) && (
                  <StopBuyerAgent mandateId={stops.onApproval.get(approval.id)!} offerId={approval.offer_id} compact />
                )}
              </>
            }
          />
        );
      })}
    </RowList>
    </Block>
  );
  const listPanel = (rows: Task[], empty: string) =>
    rows.length ? (
      <Block>
        <RowList as="ul">{rows.map(taskRow)}</RowList>
      </Block>
    ) : (
      <FieldHint>{empty}</FieldHint>
    );
  // Live buyer mandates with nothing in progress: still on, still stoppable.
  const aloneRows = stops.alone.map((mandate) => (
    <ObjectRow
      key={mandate.id}
      as="li"
      mediaHref={`/listings/${mandate.listing_id}`}
      media={mediaOf(mandate.listing_id)}
      title={titleOf(mandate.listing_id)}
      meta={mandate.status === "paused" ? "Negotiate for me is paused" : "Negotiate for me is on, with nothing in progress"}
      actions={<StopBuyerAgent mandateId={mandate.id} compact />}
    />
  ));
  const workingPanel =
    working.length || aloneRows.length ? (
      <Block>
        <RowList as="ul">
          {working.map(taskRow)}
          {aloneRows}
        </RowList>
      </Block>
    ) : (
      <FieldHint>Nothing in progress.</FieldHint>
    );

  const tabs = [
    // No counts on the tabs: the status line above says how many.
    ...(pending.length ? [{ key: "needs", label: "Needs you", live: true, panel: needsPanel }] : []),
    { key: "working", label: "Working", panel: workingPanel },
    { key: "done", label: "Done", panel: listPanel(done, "Nothing finished yet.") },
  ];
  const nothingYet = !allTasks.length && !pending.length && !handling && !buying && !stops.alone.length && !chat.length;
  capture(user.id, { event: "agent_tab_viewed", props: { needs: pending.length === 0 ? "0" : pending.length === 1 ? "1" : pending.length <= 5 ? "2-5" : "6+" } });

  return (
    <PageFrame>
      <AgentHeader status={status} />

      <SplitView aside={<WhatItDoes />} className="items-start">
      <div className="min-w-0">

      {/* Mounted whatever the page shows, so "Stopped." outlives the row
          its control sat on (stop-notice.tsx). */}
      <StopNotices>
        {mode !== "act" && (
          // AG-7: the member turned it down in Settings; nothing new starts from here.
          <Alert title={`Your agent is set to ${AGENT_MODE_LABEL[mode]}`} className="mb-6">
            {mode === "off"
              ? "It does nothing until you turn it back on. "
              : "It answers and suggests, but won't negotiate or start anything for you. "}
            <TextLink href="/settings/agent">
              Change it in Settings →
            </TextLink>
            {!chatOpen && (
              <>
                {" "}
                Your chat with it is under{" "}
                <TextLink href="/settings/agent-chat">
                  Settings → Privacy
                </TextLink>
                , where you can clear it.
              </>
            )}
          </Alert>
        )}

        {/* First visit with the chat open: the Panel beside says what it
            does, and the chat below is where to start. */}
        {workUnread ? (
          <Alert
            role="alert"
            title="What your agent is doing didn't load"
            after={
              <ButtonLink variant="live" href="/agent">
                Try again
              </ButtonLink>
            }
          >
            This page couldn&apos;t read it just now. Your agent&apos;s work itself isn&apos;t affected.
          </Alert>
        ) : nothingYet && chatOpen ? null : nothingYet ? (
          <EmptyState
            title="Your agent works for you, inside limits you set."
            action={
              <ButtonLink href="/listings" variant="live">
                Choose a listing
              </ButtonLink>
            }
          >
            Turn on “Let DRVN handle offers” on a listing: set your minimum and target, and your agent counters for you.{" "}
            {AGENT_ACCEPT_RULE} It never messages the other side.
          </EmptyState>
        ) : (
          <>
            <SheetTabs label="What your agent is doing" tabs={tabs} initialTab={view} />

            {recordUnread ? (
              <FieldHint className="mt-6">
                What your agent did didn&apos;t load. <TextLink href="/agent">Try again</TextLink>
              </FieldHint>
            ) : byDay.size > 0 && (
              <section className="mt-6 grid gap-2" aria-label="What your agent did">
                {[...byDay.entries()].reverse().map(([label, dayEvents]) => (
                  <div key={label} className="grid gap-2">
                    <ThreadDivider>{label}</ThreadDivider>
                    {dayEvents.map((event) => (
                      <ThreadEvent key={event.id} when={time(event.created_at)}>
                        {eventLine(event)}
                      </ThreadEvent>
                    ))}
                  </div>
                ))}
                {pending.map((approval) => {
                  const task = taskById.get(approval.task_id);
                  return (
                    <ThreadEvent key={approval.id} live>
                      {approvalLine(approval.reason, approval.amount_cents)} on {titleOf(task?.listing_id ?? null)}
                    </ThreadEvent>
                  );
                })}
              </section>
            )}
          </>
        )}

        {nudges.length > 0 && (
          // A5: listings that aren't moving, with a price a rule suggests. It
          // opens the editor with that price filled in; nothing changes until
          // the seller saves.
          <Block as="section" aria-label="Worth a look" className="mt-6">
            <TileHead label="Worth a look" />
            <RowList>
              {nudges.map((nudge) => (
                <ObjectRow
                  key={nudge.listingId}
                  media={{ src: nudge.image ?? undefined, alt: nudge.title }}
                  mediaHref={`/listings/${nudge.listingId}`}
                  title={nudge.title}
                  meta={`${formatPrice(nudge.priceCents)} → ${formatPrice(nudge.suggestedCents)} · ${nudge.reason}`}
                  actions={
                    <ButtonLink href={`/listings/${nudge.listingId}/edit?suggest=${nudge.suggestedCents}`} variant="ghost">
                      Review the price
                    </ButtonLink>
                  }
                />
              ))}
            </RowList>
          </Block>
        )}

        {chatOpen && <AgentChat initial={chat} about={about} jobs={await agentStepOpen("jobs")} userId={user.id} />}
      </StopNotices>
      </div>
      </SplitView>

      <Foot left="DRVN — your agent" right={<Link href="/offers">All offers →</Link>} />
    </PageFrame>
  );
}
