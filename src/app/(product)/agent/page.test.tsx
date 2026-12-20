import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 18: a read of the agent's work that failed is never
 * shown as nothing to do; it says so, with Try again.
 */

const reads = vi.hoisted(() => ({ failing: new Set<string>() }));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/agent/beta", () => ({ agentTabOpen: async () => true, agentStepOpen: async () => false }));
vi.mock("@/lib/agent/member-mode", () => ({ loadAgentMode: async () => "act" }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/features/agent/approval-actions", () => ({ ApprovalActions: () => null }));
vi.mock("@/features/agent/stop-buyer-agent", () => ({ StopBuyerAgent: () => null }));
vi.mock("@/features/agent/stop-notice", () => ({ StopNotices: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/features/agent/agent-chat", () => ({ AgentChat: () => null }));
vi.mock("@/features/agent/chat-load", () => ({ loadChat: async () => [], parseAbout: () => null, resolveAbout: async () => null }));
vi.mock("@/features/agent/nudges", () => ({ loadPriceNudges: async () => [] }));
vi.mock("@/lib/supabase/page-context", () => ({
  getViewer: async () => ({ id: "owner" }),
  getPageClient: async () => ({
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) builder[method] = () => builder;
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(reads.failing.has(table) ? { data: null, error: { message: "timeout" } } : { data: [], error: null }).then(resolve);
      return builder;
    },
  }),
}));

const { default: AgentPage } = await import("./page");
const draw = async () => renderToStaticMarkup(await AgentPage({ searchParams: Promise.resolve({}) }));

beforeEach(() => reads.failing.clear());

describe("the Agent page's reads (round 9, finding 18)", () => {
  it.each(["agent_approvals", "agent_mandates", "agent_tasks"])("a failed read of %s says so, with Try again, never as nothing running", async (table) => {
    reads.failing.add(table);
    const html = await draw();
    expect(html).toContain("What your agent is doing didn&#x27;t load");
    expect(html).toMatch(/<a[^>]*href="\/agent"[^>]*>Try again<\/a>/);
    expect(html).not.toContain("Nothing running yet");
    expect(html).not.toContain("Your agent works for you, inside limits you set.");
  });

  it("read, with nothing running, it says so", async () => {
    const html = await draw();
    expect(html).toContain("Nothing running yet");
    expect(html).not.toContain("didn&#x27;t load");
  });
});
