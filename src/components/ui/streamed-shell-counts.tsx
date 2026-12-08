"use client";

import { use, type ReactNode } from "react";

export type ShellCounts = {
  cartCount: number;
  unreadCount: number;
  offersCount: number;
  /** Conversations with something unread (N-5), not individual messages. */
  messagesCount: number;
  /** Agent tasks waiting on the member (A3a's Needs you); 0 without the beta.
   *  The shell no longer draws it: the agent has no rail row or tab (PRD
   *  2026-12 N-1, N-4), and the Selling page, where it is opened, reads its
   *  own count. */
  agentNeedsCount?: number;
};

/** Only the count-dependent navigation suspends; page content stays visible. */
export function StreamedShellCounts({ counts, children }: {
  counts: Promise<ShellCounts>;
  children: (counts: ShellCounts) => ReactNode;
}) {
  return children(use(counts));
}
