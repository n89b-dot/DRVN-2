import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
const from = vi.fn(() => ({ select: async () => ({ data: [{ step: "seller", open: true }, { step: "buyer", open: true }, { step: "chat", open: true }], error: null }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from }) }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

const { agentStepOpen, agentSteps, agentTabOpen } = await import("./beta");

/**
 * Walk-through, opinion D: agent controls marked Beta ("Negotiate for me",
 * "Ask your agent", "Let DRVN handle offers", Settings' "Your agent") showed
 * on the test server, which has the beta on. Each is drawn only through
 * these switches, and the launch has no AGENTS_BETA (tests/ci/launch-lane),
 * so at launch every one is closed, whatever /admin/agent says.
 */
describe("the agent's controls at launch (walk-through D)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    from.mockClear();
  });

  it("with no AGENTS_BETA every step is closed, and the steps aren't even read", async () => {
    vi.stubEnv("AGENTS_BETA", undefined);
    expect(await agentSteps()).toEqual({ seller: false, buyer: false, chat: false, jobs: false });
    expect(await agentTabOpen()).toBe(false);
    for (const step of ["seller", "buyer", "chat", "jobs"] as const) expect(await agentStepOpen(step)).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("with the beta on, the steps opened at /admin/agent open", async () => {
    vi.stubEnv("AGENTS_BETA", "on");
    expect(await agentSteps()).toEqual({ seller: true, buyer: true, chat: true, jobs: false });
    expect(await agentTabOpen()).toBe(true);
  });
});
