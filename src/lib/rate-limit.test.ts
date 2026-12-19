import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, capture } = vi.hoisted(() => ({ rpc: vi.fn(), capture: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/monitoring", () => ({ captureMessage: capture }));

import { allowAction, RATE_LIMITS } from "./rate-limit";

beforeEach(() => {
  rpc.mockReset();
  capture.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("allowAction: a rule that fails closed lets through only a plain yes", () => {
  it("yes passes and no refuses, for every rule", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await allowAction(RATE_LIMITS.homeAhead, "member")).toBe(true);
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await allowAction(RATE_LIMITS.react, "member")).toBe(false);
  });

  it("an answer that is neither refuses a rule that fails closed, and lets one that fails open through", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await allowAction(RATE_LIMITS.homeAhead, "member")).toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await allowAction(RATE_LIMITS.react, "member")).toBe(true);
  });

  it("a limiter that errs or throws refuses a rule that fails closed", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect(await allowAction(RATE_LIMITS.homeAhead, "member")).toBe(false);
    rpc.mockRejectedValueOnce(new Error("down"));
    expect(await allowAction(RATE_LIMITS.homeAhead, "member")).toBe(false);
  });
});
