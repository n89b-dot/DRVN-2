"use client";

import { Badge, ButtonLink, useSidePanel } from "@/components/ui";

import type { AgentAboutRef } from "./agent-panel";

/**
 * "Ask your agent" (A3c): on desktop it opens the agent beside the page,
 * about this listing or car; on a phone, or without the panel, it goes to
 * /agent with the same context chip, and Back returns. With no `about` it
 * opens the agent on nothing in particular (a list's head: "these offers").
 *
 * Drawn only where `showAskAgent` (src/lib/agent/show-ask.ts) says the
 * agent is on for DRVN and for this member; never greyed out.
 */
export function AskAgentButton({ about = null, className }: { about?: AgentAboutRef | null; className?: string }) {
  const panel = useSidePanel();
  return (
    <span className={["inline-flex items-center gap-2", className].filter(Boolean).join(" ")}>
      <ButtonLink
        href={about ? `/agent?about=${about.kind}:${about.id}` : "/agent"}
        className={className?.includes("w-full") ? "flex-1" : undefined}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || !panel.available("agent")) return;
          event.preventDefault();
          panel.open("agent", about);
        }}
      >
        Ask your agent
      </ButtonLink>
      <Badge>Beta</Badge>
    </span>
  );
}
