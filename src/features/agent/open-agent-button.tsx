"use client";

import { Badge, ButtonLink, useSidePanel } from "@/components/ui";

/**
 * The agent's one way in (PRD 2026-12 AG-8, N-1, N-4): it has no rail row
 * and no tab, and is opened from the Selling page at every screen size. On
 * desktop it opens the agent beside the page, when the chat panel is there
 * (the layouts render AgentPanel only while the chat step is open); on a
 * phone, or without the panel, it opens /agent full screen.
 *
 * The Selling page renders it only while the agent is on for the member.
 */
export function OpenAgentButton({ needs = 0, className }: { /** What the agent is waiting on the member for. */ needs?: number; className?: string }) {
  const panel = useSidePanel();
  return (
    <span className={["inline-flex flex-wrap items-center gap-2", className].filter(Boolean).join(" ")}>
      <ButtonLink
        href="/agent"
        variant="ghost"
        aria-expanded={panel.openKey === "agent" ? true : undefined}
        aria-label={needs > 0 ? `Your agent, ${needs} need${needs === 1 ? "s" : ""} you` : undefined}
        onClick={(event) => {
          // Asked at click time: panels register without re-rendering this
          // button, so a value read while rendering can predate the panel.
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0 || !panel.available("agent")) return;
          event.preventDefault();
          panel.toggle("agent");
        }}
      >
        Your agent
      </ButtonLink>
      <Badge>Beta</Badge>
      {needs > 0 && (
        <Badge tone="live">
          {needs > 9 ? "9+" : needs} need{needs === 1 ? "s" : ""} you
        </Badge>
      )}
    </span>
  );
}
