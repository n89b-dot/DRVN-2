import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * One member's agent: a list that couldn't be read says so, never "No
 * tasks." or "No agent limits set." (7.3b).
 */

type Answer = { data: unknown; error: unknown };
const mocks = vi.hoisted(() => ({ tables: new Map<string, Answer>() }));

function query(table: string) {
  const answer = () => mocks.tables.get(table) ?? { data: [], error: null };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "in"]) builder[method] = () => builder;
  builder.maybeSingle = async () => answer();
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(answer()).then(resolve, reject);
  return builder;
}

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
vi.mock("@/lib/admin/guard", () => ({
  requireAdminRead: async () => ({ role: "viewer", userId: "admin-1" }),
  adminReadClient: async () => ({ from: (table: string) => query(table) }),
}));
vi.mock("@/lib/admin/audit", () => ({ writeAudit: vi.fn() }));
vi.mock("../../agent-admin-forms", () => ({ AgentChatGate: () => null }));

const { default: AdminAgentMember } = await import("./page");

const render = async () => {
  const html = renderToStaticMarkup(await AdminAgentMember({ params: Promise.resolve({ id: "member-1" }) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};
const failed = { data: null, error: { message: "timeout" } };

beforeEach(() => {
  mocks.tables.clear();
  mocks.tables.set("profiles", { data: { id: "member-1", username: "member", display_name: "A member" }, error: null });
});

describe("one member's agent (7.3b)", () => {
  it("says each list is empty when it was read and holds nothing", async () => {
    const text = await render();
    for (const empty of ["No agent limits set.", "No tasks.", "None asked.", "Nothing recorded."]) expect(text).toContain(empty);
  });

  it("says a list couldn't be read, never that it is empty", async () => {
    for (const table of ["agent_mandates", "agent_tasks", "agent_approvals", "agent_events"]) mocks.tables.set(table, failed);
    const text = await render();
    for (const empty of ["No agent limits set.", "No tasks.", "None asked.", "Nothing recorded."]) expect(text).not.toContain(empty);
    for (const thing of ["their limits", "their tasks", "their approvals", "what the agent did"]) {
      expect(text).toContain(`Couldn't read ${thing}. Reload to try again.`);
    }
  });
});
