import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = { tab: true, chat: true, mode: "act" as "act" | "suggest" | "off" };
vi.mock("./beta", () => ({
  agentTabOpen: async () => state.tab,
  agentStepOpen: async (step: string) => (step === "chat" ? state.chat : false),
}));
const loadAgentMode = vi.fn(async () => state.mode);
vi.mock("./member-mode", () => ({ loadAgentMode: () => loadAgentMode() }));

const { showAskAgent } = await import("./show-ask");

describe("showAskAgent: shown only with the agent on for DRVN and for the member", () => {
  beforeEach(() => {
    Object.assign(state, { tab: true, chat: true, mode: "act" });
    loadAgentMode.mockClear();
  });

  it("shows with the beta's chat step open and the member on Act or Suggest", async () => {
    expect(await showAskAgent("m-1")).toBe(true);
    state.mode = "suggest";
    expect(await showAskAgent("m-1")).toBe(true);
  });

  it("is hidden, not greyed, when the member switched their agent off", async () => {
    state.mode = "off";
    expect(await showAskAgent("m-1")).toBe(false);
  });

  it("is hidden with the beta off or its chat step closed, without reading the member", async () => {
    state.tab = false;
    expect(await showAskAgent("m-1")).toBe(false);
    state.tab = true;
    state.chat = false;
    expect(await showAskAgent("m-1")).toBe(false);
    expect(loadAgentMode).not.toHaveBeenCalled();
  });

  it("is hidden signed out", async () => {
    expect(await showAskAgent(null)).toBe(false);
  });
});
