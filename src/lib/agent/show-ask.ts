import "server-only";

import { agentStepOpen, agentTabOpen } from "./beta";
import { loadAgentMode } from "./member-mode";
import { agentModeAllowsChat } from "./mode";

/**
 * Whether "Ask your agent" shows for this member (6.4, ruled 16 Dec 2026):
 * only when the agent is on for DRVN (the beta and its chat step) and for
 * the member (their mode isn't Off). Otherwise it is not drawn at all,
 * never a greyed button about a feature they switched off. Every call site
 * asks here.
 */
export async function showAskAgent(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  if (!(await agentTabOpen()) || !(await agentStepOpen("chat"))) return false;
  return agentModeAllowsChat(await loadAgentMode(userId));
}
